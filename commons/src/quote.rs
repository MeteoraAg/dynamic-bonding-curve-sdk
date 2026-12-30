//! Off-chain swap quotes: a pure port of the program's `swap2` over the pool and
//! its config. [`quote_exact_in`], [`quote_partial_fill`] and
//! [`quote_exact_out`] match its three swap modes for the same inputs,
//! including base and dynamic fee, collect-fee mode, referral, and token-2022
//! transfer fees. They do not mutate the pool; fetch it again before quoting
//! another swap.
use anchor_lang::prelude::*;

use crate::*;

#[derive(Debug, Clone, Copy)]
pub struct QuoteExactInParams<'a> {
    /// `pool_state` of a `VirtualPool` or a `TransferHookPool`.
    pub pool: &'a PoolState,
    /// The pool's `PoolConfig`, or `config` of its `ConfigWithTransferHook`.
    pub config: &'a PoolConfig,
    /// Input amount before the input mint's transfer fee.
    pub input_amount: u64,
    pub swap_base_for_quote: bool,
    pub has_referral: bool,
    /// Set only for the first swap of a pool, sent in the transaction that
    /// creates it, when the config enables the minimum fee for it. That swap
    /// passes the instructions sysvar. The quote ignores this for a config
    /// without the minimum fee, a pool that has swapped, or with a referral.
    pub eligible_for_first_swap_with_min_fee: bool,
    pub clock: &'a Clock,
    /// Raw input mint account data, legacy SPL or Token-2022.
    pub input_mint_data: &'a [u8],
    /// Raw output mint account data, legacy SPL or Token-2022.
    pub output_mint_data: &'a [u8],
}

#[derive(Debug, Clone, Copy)]
pub struct QuoteExactOutParams<'a> {
    /// `pool_state` of a `VirtualPool` or a `TransferHookPool`.
    pub pool: &'a PoolState,
    /// The pool's `PoolConfig`, or `config` of its `ConfigWithTransferHook`.
    pub config: &'a PoolConfig,
    /// Output amount the user receives, after the output mint's transfer fee.
    pub output_amount: u64,
    pub swap_base_for_quote: bool,
    pub has_referral: bool,
    /// Set only for the first swap of a pool, sent in the transaction that
    /// creates it, when the config enables the minimum fee for it. That swap
    /// passes the instructions sysvar. The quote ignores this for a config
    /// without the minimum fee, a pool that has swapped, or with a referral.
    pub eligible_for_first_swap_with_min_fee: bool,
    pub clock: &'a Clock,
    /// Raw input mint account data, legacy SPL or Token-2022.
    pub input_mint_data: &'a [u8],
    /// Raw output mint account data, legacy SPL or Token-2022.
    pub output_mint_data: &'a [u8],
}

/// The amounts of the program's `EvtSwap2` and `EvtSwap3`, under the same names.
#[derive(Debug, Clone, Copy)]
pub struct QuoteResult {
    /// The pool-side amounts and fees. `next_sqrt_price` is the pool price
    /// after the swap.
    pub swap_result: SwapResult2,
    /// What the user pays. The program compares it against the maximum input
    /// of an exact-out swap.
    pub included_transfer_fee_amount_in: u64,
    /// Output the pool sends, before the output mint's transfer fee.
    pub included_transfer_fee_amount_out: u64,
    /// What the user receives. The program compares it against the minimum
    /// output of an exact-in or partial-fill swap.
    pub excluded_transfer_fee_amount_out: u64,
}

struct SwapContext {
    fee_mode: FeeMode,
    trade_direction: TradeDirection,
    current_point: u64,
    eligible_for_first_swap_with_min_fee: bool,
}

/// The checks of the program that come before the swap mode, in its order.
fn validate_swap(
    pool: &PoolState,
    config: &PoolConfig,
    amount: u64,
    swap_base_for_quote: bool,
    has_referral: bool,
    eligible_for_first_swap_with_min_fee: bool,
    clock: &Clock,
) -> Result<SwapContext> {
    require!(amount > 0, PoolError::AmountIsZero);
    let current_point = get_current_point(config.activation_type, clock)?;
    require!(
        !pool.is_curve_complete(config.migration_quote_threshold),
        PoolError::PoolIsCompleted
    );

    let trade_direction = if swap_base_for_quote {
        TradeDirection::BaseToQuote
    } else {
        TradeDirection::QuoteToBase
    };
    let collect_fee_mode = config.get_collect_fee_mode()?;
    Ok(SwapContext {
        fee_mode: FeeMode::get_fee_mode(collect_fee_mode, trade_direction, has_referral),
        trade_direction,
        current_point,
        eligible_for_first_swap_with_min_fee: eligible_for_first_swap_with_min_fee
            && config.is_first_swap_with_min_fee_enabled()
            && pool.is_first_swap()
            && !has_referral,
    })
}

/// Quote an exact-in swap. It fails when a buy goes past the migration price or
/// a sell past the start price, use [`quote_partial_fill`] to stop there.
pub fn quote_exact_in(params: QuoteExactInParams<'_>) -> Result<QuoteResult> {
    let QuoteExactInParams {
        pool,
        config,
        input_amount,
        swap_base_for_quote,
        has_referral,
        eligible_for_first_swap_with_min_fee,
        clock,
        input_mint_data,
        output_mint_data,
    } = params;
    let SwapContext {
        fee_mode,
        trade_direction,
        current_point,
        eligible_for_first_swap_with_min_fee,
    } = validate_swap(
        pool,
        config,
        input_amount,
        swap_base_for_quote,
        has_referral,
        eligible_for_first_swap_with_min_fee,
        clock,
    )?;

    let excluded_transfer_fee_amount_in =
        calculate_transfer_fee_excluded_amount(input_mint_data, clock.epoch, input_amount)?.amount;
    require!(excluded_transfer_fee_amount_in > 0, PoolError::AmountIsZero);

    let swap_result = pool.get_swap_result_from_exact_input(
        config,
        excluded_transfer_fee_amount_in,
        &fee_mode,
        trade_direction,
        current_point,
        eligible_for_first_swap_with_min_fee,
    )?;

    let excluded_transfer_fee_amount_out = calculate_transfer_fee_excluded_amount(
        output_mint_data,
        clock.epoch,
        swap_result.output_amount,
    )?
    .amount;

    Ok(QuoteResult {
        included_transfer_fee_amount_in: input_amount,
        included_transfer_fee_amount_out: swap_result.output_amount,
        excluded_transfer_fee_amount_out,
        swap_result,
    })
}

/// Quote a partial-fill swap: an exact-in swap that stops at the migration
/// price of a buy or the start price of a sell, and takes only the input it
/// uses.
pub fn quote_partial_fill(params: QuoteExactInParams<'_>) -> Result<QuoteResult> {
    let QuoteExactInParams {
        pool,
        config,
        input_amount,
        swap_base_for_quote,
        has_referral,
        eligible_for_first_swap_with_min_fee,
        clock,
        input_mint_data,
        output_mint_data,
    } = params;
    let SwapContext {
        fee_mode,
        trade_direction,
        current_point,
        eligible_for_first_swap_with_min_fee,
    } = validate_swap(
        pool,
        config,
        input_amount,
        swap_base_for_quote,
        has_referral,
        eligible_for_first_swap_with_min_fee,
        clock,
    )?;

    let excluded_transfer_fee_amount_in =
        calculate_transfer_fee_excluded_amount(input_mint_data, clock.epoch, input_amount)?.amount;
    require!(excluded_transfer_fee_amount_in > 0, PoolError::AmountIsZero);

    let swap_result = pool.get_swap_result_from_partial_input(
        config,
        excluded_transfer_fee_amount_in,
        &fee_mode,
        trade_direction,
        current_point,
        eligible_for_first_swap_with_min_fee,
    )?;

    let excluded_transfer_fee_amount_out = calculate_transfer_fee_excluded_amount(
        output_mint_data,
        clock.epoch,
        swap_result.output_amount,
    )?
    .amount;

    let included_transfer_fee_amount_in = if swap_result.amount_left == 0 {
        input_amount
    } else {
        calculate_transfer_fee_included_amount(
            input_mint_data,
            clock.epoch,
            swap_result.included_fee_input_amount,
        )?
        .amount
    };
    // With an active rate limiter, rounding in the fee inverse can make the
    // rebuilt input exceed the input amount.
    require!(
        included_transfer_fee_amount_in <= input_amount,
        PoolError::ExceededInputAmount
    );

    Ok(QuoteResult {
        included_transfer_fee_amount_in,
        included_transfer_fee_amount_out: swap_result.output_amount,
        excluded_transfer_fee_amount_out,
        swap_result,
    })
}

/// Quote an exact-out swap. It fails when the curve cannot fill the output.
pub fn quote_exact_out(params: QuoteExactOutParams<'_>) -> Result<QuoteResult> {
    let QuoteExactOutParams {
        pool,
        config,
        output_amount,
        swap_base_for_quote,
        has_referral,
        eligible_for_first_swap_with_min_fee,
        clock,
        input_mint_data,
        output_mint_data,
    } = params;
    let SwapContext {
        fee_mode,
        trade_direction,
        current_point,
        eligible_for_first_swap_with_min_fee,
    } = validate_swap(
        pool,
        config,
        output_amount,
        swap_base_for_quote,
        has_referral,
        eligible_for_first_swap_with_min_fee,
        clock,
    )?;

    let included_transfer_fee_amount_out =
        calculate_transfer_fee_included_amount(output_mint_data, clock.epoch, output_amount)?
            .amount;

    let swap_result = pool.get_swap_result_from_exact_output(
        config,
        included_transfer_fee_amount_out,
        &fee_mode,
        trade_direction,
        current_point,
        eligible_for_first_swap_with_min_fee,
    )?;

    let included_transfer_fee_amount_in = calculate_transfer_fee_included_amount(
        input_mint_data,
        clock.epoch,
        swap_result.included_fee_input_amount,
    )?
    .amount;

    Ok(QuoteResult {
        included_transfer_fee_amount_in,
        included_transfer_fee_amount_out,
        excluded_transfer_fee_amount_out: output_amount,
        swap_result,
    })
}
