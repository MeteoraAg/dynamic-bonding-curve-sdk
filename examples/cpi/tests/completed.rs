mod common;

use anchor_lang::{prelude::*, solana_program::instruction::Instruction};
use anchor_spl::{
    token_2022::spl_token_2022, token_2022::spl_token_2022::state::Mint as Token2022Mint,
};
use common::*;
use cpi_example::{
    accounts,
    dynamic_bonding_curve::{
        self,
        types::{LockedVestingParams, TransferFeeParameters},
    },
    instruction,
};
use solana_keypair::Keypair;
use solana_signer::Signer;

/// `migration_progress` of a pool that has moved to its DAMM pool.
const CREATED_POOL: u8 = 3;

#[test]
fn partner_and_creator_withdraw_the_surplus_and_the_migration_fee() {
    let Launch {
        mut market,
        partner,
        creator,
        pool,
    } = Launch::new(config_parameters());
    market.complete_curve(&pool);
    let quote = market.quote;

    for (wallet, flag) in [(&partner, 0), (&creator, 1)] {
        let token_quote_account = quote.account(&wallet.pubkey());
        let surplus = match flag {
            0 => build(
                accounts::PartnerWithdrawSurplus {
                    pool_authority: pool_authority(),
                    config: pool.config,
                    virtual_pool: pool.address,
                    token_quote_account,
                    quote_vault: pool.quote_vault,
                    quote_mint: quote.mint,
                    fee_claimer: wallet.pubkey(),
                    token_quote_program: quote.program,
                    dbc_event_authority: event_authority(),
                    dbc_program: dynamic_bonding_curve::ID,
                },
                instruction::PartnerWithdrawSurplus {},
            ),
            _ => build(
                accounts::CreatorWithdrawSurplus {
                    pool_authority: pool_authority(),
                    config: pool.config,
                    virtual_pool: pool.address,
                    token_quote_account,
                    quote_vault: pool.quote_vault,
                    quote_mint: quote.mint,
                    creator: wallet.pubkey(),
                    token_quote_program: quote.program,
                    dbc_event_authority: event_authority(),
                    dbc_program: dynamic_bonding_curve::ID,
                },
                instruction::CreatorWithdrawSurplus {},
            ),
        };
        market.ok(surplus, &[wallet]);
        // The curve stops at the migration price, so the surplus is rounding at most.
        let surplus = market.amount(&token_quote_account);
        let state = market.pool_state(&pool);
        let withdrawn = [
            state.is_partner_withdraw_surplus,
            state.is_creator_withdraw_surplus,
        ];
        assert_eq!(withdrawn[usize::from(flag)], 1);

        let withdraw = build(
            accounts::WithdrawMigrationFee {
                pool_authority: pool_authority(),
                config: pool.config,
                virtual_pool: pool.address,
                token_quote_account,
                quote_vault: pool.quote_vault,
                quote_mint: quote.mint,
                sender: wallet.pubkey(),
                token_quote_program: quote.program,
                dbc_event_authority: event_authority(),
                dbc_program: dynamic_bonding_curve::ID,
            },
            instruction::WithdrawMigrationFee { flag },
        );
        market.ok(withdraw, &[wallet]);
        // Half of the 10% of the threshold.
        assert_eq!(
            market.amount(&token_quote_account) - surplus,
            MIGRATION_THRESHOLD / 20
        );
    }
}

#[test]
fn locks_the_vesting_tokens_migrates_and_withdraws_the_leftover() {
    let mut parameters = config_parameters();
    parameters.locked_vesting = LockedVestingParams {
        amount_per_period: 100 * TOKENS,
        cliff_duration_from_migration_time: 0,
        frequency: 1,
        number_of_period: 10,
        cliff_unlock_amount: 0,
    };
    let Launch {
        mut market,
        partner,
        creator,
        pool,
    } = Launch::new(parameters);
    market.complete_curve(&pool);

    let base = pool.base;
    let locker_base = dbc_pda(&[b"base_locker", pool.address.as_ref()]);
    let escrow = pda(&LOCKER_PROGRAM, &[b"escrow", locker_base.as_ref()]);
    let escrow_token = market.create_token_account(&escrow, &base);
    let create_locker = build(
        accounts::CreateLocker {
            virtual_pool: pool.address,
            config: pool.config,
            pool_authority: pool_authority(),
            base_vault: pool.base_vault,
            base_mint: base.mint,
            base: locker_base,
            creator: creator.pubkey(),
            escrow,
            escrow_token,
            payer: creator.pubkey(),
            token_program: base.program,
            locker_program: LOCKER_PROGRAM,
            locker_event_authority: pda(&LOCKER_PROGRAM, &[b"__event_authority"]),
            system_program: System::id(),
            dbc_program: dynamic_bonding_curve::ID,
        },
        instruction::CreateLocker {},
    );
    market.ok(create_locker, &[&creator]);
    assert_eq!(market.amount(&escrow_token), 1_000 * TOKENS);

    let damm_pool = migrate(&mut market, &pool);
    assert_eq!(market.pool_state(&pool).migration_progress, CREATED_POOL);
    assert_eq!(
        market.svm.get_account(&damm_pool).unwrap().owner,
        DAMM_V2_PROGRAM
    );

    let token_base_account = market.create_token_account(&partner.pubkey(), &base);
    market.ok(withdraw_leftover(&pool, partner.pubkey()), &[&creator]);
    assert!(market.amount(&token_base_account) > 0);
    assert_eq!(market.pool_state(&pool).is_withdraw_leftover, 1);
}

#[test]
fn leftover_receiver_signs_when_the_base_mint_takes_a_transfer_fee() {
    let mut market = Market::new();
    let partner = market.funded_wallet(0);
    let creator = market.funded_wallet(0);
    let mut parameters = config_parameters();
    parameters.token_type = 1;
    parameters.migrated_pool_fee.collect_fee_mode = 2;
    parameters.compounding_fee_bps = 5_000;

    let config = Keypair::new();
    let create_config = build(
        accounts::CreateConfig2 {
            config: config.pubkey(),
            fee_claimer: partner.pubkey(),
            leftover_receiver: partner.pubkey(),
            quote_mint: market.quote.mint,
            payer: partner.pubkey(),
            system_program: System::id(),
            dbc_event_authority: event_authority(),
            dbc_program: dynamic_bonding_curve::ID,
        },
        instruction::CreateConfig2 {
            config_parameters: parameters,
            transfer_fee_parameters: Some(TransferFeeParameters {
                transfer_fee_basis_points: 100,
                withheld_authority: 0,
                migrated_transfer_fee_authority_option: 0,
            }),
        },
    );
    market.ok(create_config, &[&partner, &config]);

    let base_mint = Keypair::new();
    let pool = market.pool(config.pubkey(), base_mint.pubkey(), spl_token_2022::ID);
    let initialize = build(
        accounts::InitializeVirtualPoolWithToken2022 {
            config: config.pubkey(),
            pool_authority: pool_authority(),
            creator: creator.pubkey(),
            base_mint: pool.base.mint,
            quote_mint: market.quote.mint,
            pool: pool.address,
            base_vault: pool.base_vault,
            quote_vault: pool.quote_vault,
            payer: creator.pubkey(),
            token_quote_program: market.quote.program,
            token_program: spl_token_2022::ID,
            system_program: System::id(),
            dbc_event_authority: event_authority(),
            dbc_program: dynamic_bonding_curve::ID,
        },
        instruction::InitializeVirtualPoolWithToken2022 {
            params: token_parameters(),
        },
    );
    market.ok(initialize, &[&creator, &base_mint]);
    market.complete_curve(&pool);
    migrate(&mut market, &pool);

    let token_base_account = market.create_token_account(&partner.pubkey(), &pool.base);
    let mut withdraw = withdraw_leftover(&pool, partner.pubkey());
    let failure = market.send(withdraw.clone(), &[&creator]).unwrap_err();
    assert_custom_error(failure, anchor_lang::error::ErrorCode::AccountNotSigner);

    for account in &mut withdraw.accounts {
        if account.pubkey == partner.pubkey() {
            account.is_signer = true;
        }
    }
    market.ok(withdraw, &[&creator, &partner]);
    let supply = market.mint::<Token2022Mint>(&pool.base.mint).supply;
    assert_eq!(supply, TOKEN_SUPPLY);
    let account = market.svm.get_account(&token_base_account).unwrap();
    assert!(u64::from_le_bytes(account.data[64..72].try_into().unwrap()) > 0);
}

fn withdraw_leftover(pool: &Pool, leftover_receiver: Pubkey) -> Instruction {
    build(
        accounts::WithdrawLeftover {
            pool_authority: pool_authority(),
            config: pool.config,
            virtual_pool: pool.address,
            token_base_account: pool.base.account(&leftover_receiver),
            base_vault: pool.base_vault,
            base_mint: pool.base.mint,
            leftover_receiver,
            token_base_program: pool.base.program,
            dbc_event_authority: event_authority(),
            dbc_program: dynamic_bonding_curve::ID,
        },
        instruction::WithdrawLeftover {},
    )
}

/// Migrates a completed pool to a new DAMM v2 pool and returns its address.
fn migrate(market: &mut Market, pool: &Pool) -> Pubkey {
    let damm_config = create_damm_v2_config(market);
    let payer = market.funded_wallet(0);
    let first_position_nft_mint = Keypair::new();
    let second_position_nft_mint = Keypair::new();
    let (base, quote) = (pool.base, market.quote);
    let damm = |seeds: &[&[u8]]| pda(&DAMM_V2_PROGRAM, seeds);
    let damm_pool = damm(&[
        b"pool",
        damm_config.as_ref(),
        base.mint.max(quote.mint).as_ref(),
        base.mint.min(quote.mint).as_ref(),
    ]);
    let vault = |mint: Pubkey| damm(&[b"token_vault", mint.as_ref(), damm_pool.as_ref()]);
    let nft_account = |mint: &Keypair| damm(&[b"position_nft_account", mint.pubkey().as_ref()]);
    let position = |mint: &Keypair| damm(&[b"position", mint.pubkey().as_ref()]);

    let mut migration = build(
        accounts::MigrationDammV2 {
            virtual_pool: pool.address,
            migration_metadata: dynamic_bonding_curve::ID,
            config: pool.config,
            pool_authority: pool_authority(),
            pool: damm_pool,
            first_position_nft_mint: first_position_nft_mint.pubkey(),
            first_position_nft_account: nft_account(&first_position_nft_mint),
            first_position: position(&first_position_nft_mint),
            second_position_nft_mint: Some(second_position_nft_mint.pubkey()),
            second_position_nft_account: Some(nft_account(&second_position_nft_mint)),
            second_position: Some(position(&second_position_nft_mint)),
            damm_pool_authority: damm(&[b"pool_authority"]),
            amm_program: DAMM_V2_PROGRAM,
            base_mint: base.mint,
            quote_mint: quote.mint,
            token_a_vault: vault(base.mint),
            token_b_vault: vault(quote.mint),
            base_vault: pool.base_vault,
            quote_vault: pool.quote_vault,
            payer: payer.pubkey(),
            token_base_program: base.program,
            token_quote_program: quote.program,
            token_2022_program: spl_token_2022::ID,
            damm_event_authority: damm(&[b"__event_authority"]),
            system_program: System::id(),
            dbc_program: dynamic_bonding_curve::ID,
        },
        instruction::MigrationDammV2 {},
    );
    migration
        .accounts
        .push(AccountMeta::new_readonly(damm_config, false));
    market.ok(
        migration,
        &[&payer, &first_position_nft_mint, &second_position_nft_mint],
    );
    damm_pool
}

/// A DAMM v2 config that only DBC can create pools with. DAMM v2 operators make these; the
/// fixture lets any wallet be its admin.
fn create_damm_v2_config(market: &mut Market) -> Pubkey {
    let admin = market.funded_wallet(0);
    let damm = |seeds: &[&[u8]]| pda(&DAMM_V2_PROGRAM, seeds);
    let operator = damm(&[b"operator", admin.pubkey().as_ref()]);
    let index: u64 = 0;
    let config = damm(&[b"config", &index.to_le_bytes()]);
    let accounts = |new_account: Pubkey, other: Pubkey| {
        vec![
            AccountMeta::new(new_account, false),
            AccountMeta::new_readonly(other, false),
            AccountMeta::new_readonly(admin.pubkey(), true),
            AccountMeta::new(admin.pubkey(), true),
            AccountMeta::new_readonly(System::id(), false),
            AccountMeta::new_readonly(damm(&[b"__event_authority"]), false),
            AccountMeta::new_readonly(DAMM_V2_PROGRAM, false),
        ]
    };

    // `create_operator_account` with the permission to create configs.
    let mut data = vec![221, 64, 246, 149, 240, 153, 229, 163];
    data.extend(1u128.to_le_bytes());
    let create_operator = Instruction {
        program_id: DAMM_V2_PROGRAM,
        accounts: accounts(operator, admin.pubkey()),
        data,
    };
    market.ok(create_operator, &[&admin]);

    // `create_dynamic_config`, for pools of any quote mint.
    let mut data = vec![81, 251, 122, 78, 66, 57, 208, 82];
    data.extend(index.to_le_bytes());
    data.extend(pool_authority().to_bytes());
    data.extend(1u128.to_le_bytes());
    let create_config = Instruction {
        program_id: DAMM_V2_PROGRAM,
        accounts: accounts(config, operator),
        data,
    };
    market.ok(create_config, &[&admin]);
    config
}
