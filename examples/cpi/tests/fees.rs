mod common;

use common::*;
use cpi_example::{
    accounts,
    dynamic_bonding_curve::{self, types::TransferHookAccountsInfo},
    instruction,
};
use solana_keypair::Keypair;
use solana_signer::Signer;

#[test]
fn partner_and_creator_claim_their_trading_fees() {
    let Launch {
        mut market,
        partner,
        creator,
        pool,
    } = Launch::new(config_parameters());
    market.trade(&pool);
    let (base, quote) = (pool.base, market.quote);
    market.create_token_account(&partner.pubkey(), &base);
    market.create_token_account(&creator.pubkey(), &base);
    let owed = market.pool_state(&pool);
    assert!(owed.partner_base_fee > 0 && owed.partner_quote_fee > 0);
    assert!(owed.creator_base_fee > 0 && owed.creator_quote_fee > 0);

    let claim = build(
        accounts::ClaimTradingFee2 {
            pool_authority: pool_authority(),
            config: pool.config,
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
            transfer_hook_accounts_info: TransferHookAccountsInfo { slices: vec![] },
        },
    );
    market.ok(claim, &[&partner]);
    assert_eq!(
        market.balance(&base, &partner.pubkey()),
        owed.partner_base_fee
    );
    assert_eq!(
        market.balance(&quote, &partner.pubkey()),
        owed.partner_quote_fee
    );

    // The amounts are maximums.
    let claim = build(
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
            max_base_amount: 1,
            max_quote_amount: 2,
            transfer_hook_accounts_info: TransferHookAccountsInfo { slices: vec![] },
        },
    );
    market.ok(claim, &[&creator]);
    assert_eq!(market.balance(&base, &creator.pubkey()), 1);
    assert_eq!(market.balance(&quote, &creator.pubkey()), 2);
    let state = market.pool_state(&pool);
    assert_eq!(state.creator_base_fee, owed.creator_base_fee - 1);
    assert_eq!(state.creator_quote_fee, owed.creator_quote_fee - 2);
}

#[test]
fn partner_claims_its_share_of_the_pool_creation_fee() {
    let Launch {
        mut market,
        partner,
        pool,
        ..
    } = Launch::new(config_parameters());
    let fee_receiver = Keypair::new().pubkey();
    market.svm.airdrop(&fee_receiver, 1_000_000_000).unwrap();

    let claim = build(
        accounts::ClaimPartnerPoolCreationFee {
            config: pool.config,
            pool: pool.address,
            fee_claimer: partner.pubkey(),
            fee_receiver,
            dbc_event_authority: event_authority(),
            dbc_program: dynamic_bonding_curve::ID,
        },
        instruction::ClaimPartnerPoolCreationFee {},
    );
    market.ok(claim, &[&partner]);

    // DBC keeps 10% of the fee for the protocol.
    assert_eq!(
        market.svm.get_balance(&fee_receiver).unwrap(),
        1_000_000_000 + POOL_CREATION_FEE * 9 / 10
    );
}
