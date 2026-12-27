mod common;

use anchor_lang::{error::ErrorCode, prelude::*};
use common::*;
use cpi_example::dynamic_bonding_curve::{self, error::DynamicBondingCurveError};
use solana_signer::Signer;

const INSTRUCTIONS_SYSVAR: Pubkey = pubkey!("Sysvar1nstructions1111111111111111111111111");

#[test]
fn swaps_in_both_directions_and_returns_the_amount_received() {
    let Launch {
        mut market, pool, ..
    } = Launch::new(config_parameters());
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
        let metadata = market.ok(swap, &[&user]);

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
fn swap_pays_the_referral_account() {
    let Launch {
        mut market, pool, ..
    } = Launch::new(config_parameters());
    let user = market.funded_wallet(100 * TOKENS);
    let referrer = market.funded_wallet(0).pubkey();
    let (base, quote) = (pool.base, market.quote);
    market.create_token_account(&user.pubkey(), &base);
    let referral_token_account = market.create_token_account(&referrer, &base);

    let mut accounts = market.swap_accounts(&pool, &user.pubkey(), (&quote, &base));
    accounts.referral_token_account = Some(referral_token_account);
    let swap = build(
        accounts,
        cpi_example::instruction::Swap2 {
            params: exact_in(10 * TOKENS, 0),
        },
    );
    market.ok(swap, &[&user]);

    assert!(market.amount(&referral_token_account) > 0);
}

#[test]
fn swap_fails_below_the_minimum_amount_out() {
    let Launch {
        mut market, pool, ..
    } = Launch::new(config_parameters());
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
    let Launch {
        mut market, pool, ..
    } = Launch::new(config_parameters());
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
    let Launch {
        mut market, pool, ..
    } = Launch::new(config_parameters());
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
    market.ok(with_the_sysvar, &[&user]);
}
