mod common;

use anchor_lang::{prelude::*, solana_program::instruction::Instruction};
use anchor_spl::{associated_token, token_2022::spl_token_2022};
use common::*;
use cpi_example::{
    accounts,
    dynamic_bonding_curve::{
        self,
        accounts::ConfigWithTransferHook,
        types::{AccountsType, RemainingAccountsSlice, TransferHookAccountsInfo},
    },
    instruction,
};
use solana_keypair::Keypair;
use solana_signer::Signer;

#[test]
fn launches_trades_and_claims_fees_on_a_transfer_hook_pool() {
    let mut market = Market::new();
    let partner = market.funded_wallet(0);
    let creator = market.funded_wallet(0);
    let user = market.funded_wallet(100_000 * TOKENS);
    let config = Keypair::new();
    let mut parameters = config_parameters();
    parameters.token_type = 1;

    let create_config = build(
        accounts::CreateConfigWithTransferHook {
            config: config.pubkey(),
            fee_claimer: partner.pubkey(),
            leftover_receiver: partner.pubkey(),
            quote_mint: market.quote.mint,
            transfer_hook_program: HOOK_PROGRAM,
            payer: partner.pubkey(),
            system_program: System::id(),
            dbc_event_authority: event_authority(),
            dbc_program: dynamic_bonding_curve::ID,
        },
        instruction::CreateConfigWithTransferHook {
            config_parameters: parameters,
        },
    );
    market.ok(create_config, &[&partner, &config]);
    let state: ConfigWithTransferHook = market.state(&config.pubkey());
    assert_eq!(state.transfer_hook_program, HOOK_PROGRAM);

    let base_mint = Keypair::new();
    let pool = market.pool(config.pubkey(), base_mint.pubkey(), spl_token_2022::ID);
    let (base, quote) = (pool.base, market.quote);
    let initialize = build(
        accounts::InitializeVirtualPoolWithToken2022TransferHook {
            config: config.pubkey(),
            pool_authority: pool_authority(),
            creator: creator.pubkey(),
            base_mint: base.mint,
            quote_mint: quote.mint,
            pool: pool.address,
            base_vault: pool.base_vault,
            quote_vault: pool.quote_vault,
            transfer_hook_program: HOOK_PROGRAM,
            payer: creator.pubkey(),
            token_quote_program: quote.program,
            token_program: spl_token_2022::ID,
            system_program: System::id(),
            dbc_event_authority: event_authority(),
            dbc_program: dynamic_bonding_curve::ID,
        },
        instruction::InitializeVirtualPoolWithToken2022TransferHook {
            params: token_parameters(),
        },
    );
    market.ok(initialize, &[&creator, &base_mint]);
    assert_eq!(market.pool_state(&pool).creator, creator.pubkey());

    let (initialize_hook, hook_accounts) = transfer_hook(&creator.pubkey(), &base.mint);
    market.ok(initialize_hook, &[&creator]);
    let hook_info = || TransferHookAccountsInfo {
        slices: vec![RemainingAccountsSlice {
            accounts_type: AccountsType::TransferHookBase,
            length: 3,
        }],
    };

    market.create_token_account(&user.pubkey(), &base);
    let mut swap = build(
        accounts::Swap2WithTransferHook {
            pool_authority: pool_authority(),
            config: config.pubkey(),
            pool: pool.address,
            input_token_account: quote.account(&user.pubkey()),
            output_token_account: base.account(&user.pubkey()),
            base_vault: pool.base_vault,
            quote_vault: pool.quote_vault,
            base_mint: base.mint,
            quote_mint: quote.mint,
            payer: user.pubkey(),
            token_base_program: base.program,
            token_quote_program: quote.program,
            referral_token_account: None,
            dbc_event_authority: event_authority(),
            dbc_program: dynamic_bonding_curve::ID,
        },
        instruction::Swap2WithTransferHook {
            params: exact_in(100_000 * TOKENS, 0),
            transfer_hook_accounts_info: hook_info(),
        },
    );
    swap.accounts.extend(hook_accounts.clone());
    let metadata = market.ok(swap, &[&user]);
    let received = market.balance(&base, &user.pubkey());
    assert!(received > 0);
    assert_eq!(metadata.return_data.data, received.to_le_bytes());

    let owed = market.pool_state(&pool);
    market.create_token_account(&partner.pubkey(), &base);
    let mut claim = build(
        accounts::ClaimTradingFee2 {
            pool_authority: pool_authority(),
            config: config.pubkey(),
            pool: pool.address,
            token_a_account: base.account(&partner.pubkey()),
            token_b_account: quote.account(&partner.pubkey()),
            base_vault: pool.base_vault,
            quote_vault: pool.quote_vault,
            base_mint: base.mint,
            quote_mint: quote.mint,
            fee_claimer: partner.pubkey(),
            token_base_program: base.program,
            token_quote_program: quote.program,
            dbc_event_authority: event_authority(),
            dbc_program: dynamic_bonding_curve::ID,
        },
        instruction::ClaimTradingFee2 {
            max_amount_a: u64::MAX,
            max_amount_b: u64::MAX,
            transfer_hook_accounts_info: hook_info(),
        },
    );
    claim.accounts.extend(hook_accounts.clone());
    market.ok(claim, &[&partner]);
    assert!(owed.partner_base_fee > 0);
    assert_eq!(
        market.balance(&base, &partner.pubkey()),
        owed.partner_base_fee
    );

    market.create_token_account(&creator.pubkey(), &base);
    let mut claim = build(
        accounts::ClaimCreatorTradingFee2 {
            pool_authority: pool_authority(),
            pool: pool.address,
            token_a_account: base.account(&creator.pubkey()),
            token_b_account: quote.account(&creator.pubkey()),
            base_vault: pool.base_vault,
            quote_vault: pool.quote_vault,
            base_mint: base.mint,
            quote_mint: quote.mint,
            creator: creator.pubkey(),
            token_base_program: base.program,
            token_quote_program: quote.program,
            dbc_event_authority: event_authority(),
            dbc_program: dynamic_bonding_curve::ID,
        },
        instruction::ClaimCreatorTradingFee2 {
            max_base_amount: u64::MAX,
            max_quote_amount: u64::MAX,
            transfer_hook_accounts_info: hook_info(),
        },
    );
    claim.accounts.extend(hook_accounts);
    market.ok(claim, &[&creator]);
    assert_eq!(
        market.balance(&base, &creator.pubkey()),
        owed.creator_base_fee
    );
}

/// The instruction that sets up the test hook for `mint`, and the accounts the hook takes.
fn transfer_hook(payer: &Pubkey, mint: &Pubkey) -> (Instruction, Vec<AccountMeta>) {
    let extra_account_metas = pda(&HOOK_PROGRAM, &[b"extra-account-metas", mint.as_ref()]);
    let counter = pda(&HOOK_PROGRAM, &[b"counter", mint.as_ref()]);
    let initialize = Instruction {
        program_id: HOOK_PROGRAM,
        accounts: vec![
            AccountMeta::new(*payer, true),
            AccountMeta::new(extra_account_metas, false),
            AccountMeta::new_readonly(*mint, false),
            AccountMeta::new(counter, false),
            AccountMeta::new_readonly(spl_token_2022::ID, false),
            AccountMeta::new_readonly(associated_token::ID, false),
            AccountMeta::new_readonly(System::id(), false),
        ],
        data: vec![92, 197, 174, 197, 41, 124, 19, 3],
    };
    let accounts = vec![
        AccountMeta::new_readonly(extra_account_metas, false),
        AccountMeta::new(counter, false),
        AccountMeta::new_readonly(HOOK_PROGRAM, false),
    ];
    (initialize, accounts)
}
