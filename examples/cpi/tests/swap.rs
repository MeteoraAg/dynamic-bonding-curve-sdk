mod common;

use anchor_lang::{
    error::ErrorCode, prelude::*, solana_program::instruction::Instruction, InstructionData,
};
use common::*;
use cpi_example::dynamic_bonding_curve::{
    self,
    client::{accounts, args},
    error::DynamicBondingCurveError,
    types::InitializePoolParameters,
};
use solana_keypair::Keypair;
use solana_signer::Signer;

const INSTRUCTIONS_SYSVAR: Pubkey = pubkey!("Sysvar1nstructions1111111111111111111111111");

/// Creates a pool by calling DBC directly.
fn create_pool(market: &mut Market) -> Pool {
    let creator = market.funded_wallet(0);
    let base_mint = Keypair::new();
    let pool = market.pool(base_mint.pubkey());

    let instruction = Instruction {
        program_id: dynamic_bonding_curve::ID,
        accounts: accounts::InitializeVirtualPoolWithSplToken {
            config: market.config,
            pool_authority: pool_authority(),
            creator: creator.pubkey(),
            base_mint: pool.base.mint,
            quote_mint: market.quote.mint,
            pool: pool.address,
            base_vault: pool.base_vault,
            quote_vault: pool.quote_vault,
            mint_metadata: pool.metadata,
            metadata_program: METADATA_PROGRAM,
            payer: creator.pubkey(),
            token_quote_program: market.quote.program,
            token_program: pool.base.program,
            system_program: System::id(),
            event_authority: event_authority(),
            program: dynamic_bonding_curve::ID,
        }
        .to_account_metas(None),
        data: args::InitializeVirtualPoolWithSplToken {
            params: InitializePoolParameters {
                name: "Example".to_string(),
                symbol: "EXAMPLE".to_string(),
                uri: "https://example.com/token.json".to_string(),
            },
        }
        .data(),
    };
    market.send(instruction, &[&creator, &base_mint]).unwrap();
    pool
}

#[test]
fn swaps_in_both_directions_and_returns_the_amount_received() {
    let mut market = Market::new();
    let pool = create_pool(&mut market);
    let user = market.funded_wallet(100 * TOKENS);
    let (base, quote) = (pool.base, market.quote);
    market.create_token_account(&user.pubkey(), &base);

    // Buys the base token, then sells part of it.
    for (input, output, amount_in) in [(quote, base, 10 * TOKENS), (base, quote, 5 * TOKENS)] {
        let input_before = market.balance(&input, &user.pubkey());
        let output_before = market.balance(&output, &user.pubkey());
        let minimum_amount_out = amount_in * 9 / 10;

        let swap = market.swap(
            &pool,
            &user.pubkey(),
            (&input, &output),
            amount_in,
            minimum_amount_out,
        );
        let metadata = market.send(swap, &[&user]).unwrap();

        let received = market.balance(&output, &user.pubkey()) - output_before;
        assert!(received >= minimum_amount_out);
        assert_eq!(
            market.balance(&input, &user.pubkey()),
            input_before - amount_in
        );
        assert_eq!(metadata.return_data.data, received.to_le_bytes());
    }
}

#[test]
fn swap_fails_below_the_minimum_amount_out() {
    let mut market = Market::new();
    let pool = create_pool(&mut market);
    let user = market.funded_wallet(100 * TOKENS);
    let (base, quote) = (pool.base, market.quote);
    market.create_token_account(&user.pubkey(), &base);

    let swap = market.swap(
        &pool,
        &user.pubkey(),
        (&quote, &base),
        10 * TOKENS,
        10 * TOKENS,
    );
    let failure = market.send(swap, &[&user]).unwrap_err();

    assert_custom_error(failure, DynamicBondingCurveError::ExceededSlippage);
}

#[test]
fn swap_rejects_another_program_in_place_of_dbc() {
    let mut market = Market::new();
    let pool = create_pool(&mut market);
    let user = market.funded_wallet(100 * TOKENS);
    let (base, quote) = (pool.base, market.quote);
    market.create_token_account(&user.pubkey(), &base);

    let mut swap = market.swap(&pool, &user.pubkey(), (&quote, &base), 10 * TOKENS, 0);
    replace_account(&mut swap, dynamic_bonding_curve::ID, cpi_example::ID);
    let failure = market.send(swap, &[&user]).unwrap_err();

    assert_custom_error(failure, ErrorCode::InvalidProgramId);
}

#[test]
fn swap_passes_the_remaining_accounts_on() {
    let mut market = Market::new();
    let pool = create_pool(&mut market);
    let user = market.funded_wallet(100 * TOKENS);
    let (base, quote) = (pool.base, market.quote);
    market.create_token_account(&user.pubkey(), &base);
    let swap = market.swap(&pool, &user.pubkey(), (&quote, &base), 10 * TOKENS, 0);

    let mut with_another_account = swap.clone();
    with_another_account
        .accounts
        .push(AccountMeta::new_readonly(System::id(), false));
    let failure = market.send(with_another_account, &[&user]).unwrap_err();
    assert_custom_error(failure, DynamicBondingCurveError::InvalidInstructionsSysvar);

    let mut with_the_sysvar = swap;
    with_the_sysvar
        .accounts
        .push(AccountMeta::new_readonly(INSTRUCTIONS_SYSVAR, false));
    market.send(with_the_sysvar, &[&user]).unwrap();
}
