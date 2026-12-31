use anchor_lang::prelude::*;
use ruint::aliases::U256;

use crate::*;

/// Base token between two prices of one curve segment.
///
/// # Formula
///
/// * `Δa = L * (1 / √P_lower - 1 / √P_upper)`
/// * i.e. `L * (√P_upper - √P_lower) / (√P_upper * √P_lower)`
pub fn get_delta_amount_base_unsigned_256(
    lower_sqrt_price: u128,
    upper_sqrt_price: u128,
    liquidity: u128,
    round: Rounding,
) -> Result<U256> {
    let numerator_1 = U256::from(liquidity);
    let numerator_2 = U256::from(upper_sqrt_price.safe_sub(lower_sqrt_price)?);

    let denominator = U256::from(lower_sqrt_price).safe_mul(U256::from(upper_sqrt_price))?;

    let result = mul_div_u256(numerator_1, numerator_2, denominator, round)
        .ok_or(PoolError::MathOverflow)?;
    Ok(result)
}

pub fn get_delta_amount_base_unsigned(
    lower_sqrt_price: u128,
    upper_sqrt_price: u128,
    liquidity: u128,
    round: Rounding,
) -> Result<u64> {
    let result =
        get_delta_amount_base_unsigned_256(lower_sqrt_price, upper_sqrt_price, liquidity, round)?;
    require!(result <= U256::from(u64::MAX), PoolError::MathOverflow);
    Ok(result.try_into().map_err(|_| PoolError::TypeCastFailed)?)
}

/// Quote token between two prices of one curve segment.
///
/// # Formula
///
/// * `Δb = L * (√P_upper - √P_lower)`
pub fn get_delta_amount_quote_unsigned_256(
    lower_sqrt_price: u128,
    upper_sqrt_price: u128,
    liquidity: u128,
    round: Rounding,
) -> Result<U256> {
    let liquidity = U256::from(liquidity);
    let delta_sqrt_price = U256::from(upper_sqrt_price.safe_sub(lower_sqrt_price)?);
    let prod = liquidity.safe_mul(delta_sqrt_price)?;

    match round {
        Rounding::Up => {
            let denominator = U256::from(1).safe_shl(128)?;
            let result = prod.div_ceil(denominator);
            Ok(result)
        }
        Rounding::Down => {
            let (result, _) = prod.overflowing_shr(128);
            Ok(result)
        }
    }
}

pub fn get_delta_amount_quote_unsigned(
    lower_sqrt_price: u128,
    upper_sqrt_price: u128,
    liquidity: u128,
    round: Rounding,
) -> Result<u64> {
    let result =
        get_delta_amount_quote_unsigned_256(lower_sqrt_price, upper_sqrt_price, liquidity, round)?;
    require!(result <= U256::from(u64::MAX), PoolError::MathOverflow);
    Ok(result.try_into().map_err(|_| PoolError::TypeCastFailed)?)
}

/// The price after `amount_in` goes into a segment, rounded so that it does not
/// pass the target price.
pub fn get_next_sqrt_price_from_input(
    sqrt_price: u128,
    liquidity: u128,
    amount_in: u64,
    base_for_quote: bool,
) -> Result<u128> {
    require!(sqrt_price > 0 && liquidity > 0, PoolError::MathOverflow);

    if base_for_quote {
        get_next_sqrt_price_from_base_amount_in_rounding_up(sqrt_price, liquidity, amount_in)
    } else {
        get_next_sqrt_price_from_quote_amount_in_rounding_down(sqrt_price, liquidity, amount_in)
    }
}

/// The price after `amount_out` leaves a segment.
pub fn get_next_sqrt_price_from_output(
    sqrt_price: u128,
    liquidity: u128,
    amount_out: u64,
    base_for_quote: bool,
) -> Result<u128> {
    require!(sqrt_price > 0 && liquidity > 0, PoolError::MathOverflow);

    if base_for_quote {
        get_next_sqrt_price_from_quote_amount_out_rounding_down(sqrt_price, liquidity, amount_out)
    } else {
        get_next_sqrt_price_from_base_amount_out_rounding_up(sqrt_price, liquidity, amount_out)
    }
}

/// `√P' = √P - Δy / L`
fn get_next_sqrt_price_from_quote_amount_out_rounding_down(
    sqrt_price: u128,
    liquidity: u128,
    amount: u64,
) -> Result<u128> {
    let liquidity = U256::from(liquidity);
    let q_amount = U256::from(amount).safe_shl(128)?;
    let quotient = q_amount.div_ceil(liquidity);
    let result = U256::from(sqrt_price)
        .safe_sub(quotient)?
        .try_into()
        .map_err(|_| PoolError::TypeCastFailed)?;

    Ok(result)
}

/// `√P' = √P * L / (L - Δx * √P)`
fn get_next_sqrt_price_from_base_amount_out_rounding_up(
    sqrt_price: u128,
    liquidity: u128,
    amount: u64,
) -> Result<u128> {
    if amount == 0 {
        return Ok(sqrt_price);
    }
    let sqrt_price = U256::from(sqrt_price);
    let liquidity = U256::from(liquidity);

    let product = U256::from(amount).safe_mul(sqrt_price)?;
    let denominator = liquidity.safe_sub(product)?;

    let result = mul_div_u256(liquidity, sqrt_price, denominator, Rounding::Up)
        .ok_or(PoolError::TypeCastFailed)?
        .try_into()
        .map_err(|_| PoolError::TypeCastFailed)?;
    Ok(result)
}

/// `√P' = √P * L / (L + Δx * √P)`
fn get_next_sqrt_price_from_base_amount_in_rounding_up(
    sqrt_price: u128,
    liquidity: u128,
    amount: u64,
) -> Result<u128> {
    if amount == 0 {
        return Ok(sqrt_price);
    }
    let sqrt_price = U256::from(sqrt_price);
    let liquidity = U256::from(liquidity);

    let product = U256::from(amount).safe_mul(sqrt_price)?;
    let denominator = liquidity.safe_add(product)?;
    let result = mul_div_u256(liquidity, sqrt_price, denominator, Rounding::Up)
        .ok_or(PoolError::MathOverflow)?;
    Ok(result.try_into().map_err(|_| PoolError::TypeCastFailed)?)
}

/// `√P' = √P + Δy / L`
fn get_next_sqrt_price_from_quote_amount_in_rounding_down(
    sqrt_price: u128,
    liquidity: u128,
    amount: u64,
) -> Result<u128> {
    let quotient = U256::from(amount)
        .safe_shl(128)?
        .safe_div(U256::from(liquidity))?;

    let result = U256::from(sqrt_price).safe_add(quotient)?;
    Ok(result.try_into().map_err(|_| PoolError::TypeCastFailed)?)
}
