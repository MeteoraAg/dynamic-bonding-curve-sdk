//! Base fee handlers ported from the program.
use anchor_lang::prelude::*;
use num_enum::{IntoPrimitive, TryFromPrimitive};
use ruint::aliases::U256;

use crate::*;

#[repr(u8)]
#[derive(Clone, Copy, Debug, PartialEq, Eq, IntoPrimitive, TryFromPrimitive)]
pub enum BaseFeeMode {
    /// `fee = cliff_fee_numerator - passed_period * reduction_factor`, with
    /// `passed_period = (current_point - activation_point) / period_frequency`.
    FeeSchedulerLinear,
    /// `fee = cliff_fee_numerator * (1 - reduction_factor / 10_000) ^ passed_period`.
    FeeSchedulerExponential,
    /// Deprecated for new configs and pools. Existing pools charge a fee that
    /// grows with the amount of a buy, for a while after activation.
    RateLimiter,
}

pub trait BaseFeeHandler {
    fn get_base_fee_numerator_from_included_fee_amount(
        &self,
        current_point: u64,
        activation_point: u64,
        trade_direction: TradeDirection,
        included_fee_amount: u64,
    ) -> Result<u64>;

    fn get_base_fee_numerator_from_excluded_fee_amount(
        &self,
        current_point: u64,
        activation_point: u64,
        trade_direction: TradeDirection,
        excluded_fee_amount: u64,
    ) -> Result<u64>;

    fn get_min_base_fee_numerator(&self) -> Result<u64>;
}

impl BaseFeeConfig {
    pub fn get_base_fee_mode(&self) -> Result<BaseFeeMode> {
        BaseFeeMode::try_from(self.base_fee_mode).map_err(|_| PoolError::InvalidBaseFeeMode.into())
    }

    pub fn get_base_fee_handler(&self) -> Result<Box<dyn BaseFeeHandler>> {
        let base_fee_mode = self.get_base_fee_mode()?;
        Ok(match base_fee_mode {
            BaseFeeMode::FeeSchedulerLinear | BaseFeeMode::FeeSchedulerExponential => {
                Box::new(FeeScheduler {
                    cliff_fee_numerator: self.cliff_fee_numerator,
                    number_of_period: self.first_factor,
                    period_frequency: self.second_factor,
                    reduction_factor: self.third_factor,
                    base_fee_mode,
                })
            }
            BaseFeeMode::RateLimiter => Box::new(FeeRateLimiter {
                cliff_fee_numerator: self.cliff_fee_numerator,
                fee_increment_bps: self.first_factor,
                max_limiter_duration: self.second_factor,
                reference_amount: self.third_factor,
            }),
        })
    }
}

#[derive(Debug, Clone, Copy)]
pub struct FeeScheduler {
    pub cliff_fee_numerator: u64,
    pub number_of_period: u16,
    pub period_frequency: u64,
    pub reduction_factor: u64,
    pub base_fee_mode: BaseFeeMode,
}

impl FeeScheduler {
    fn get_base_fee_numerator_by_period(&self, period: u64) -> Result<u64> {
        let period = period.min(self.number_of_period.into());
        match self.base_fee_mode {
            BaseFeeMode::FeeSchedulerLinear => Ok(self
                .cliff_fee_numerator
                .safe_sub(self.reduction_factor.safe_mul(period)?)?),
            BaseFeeMode::FeeSchedulerExponential => {
                let period = u16::try_from(period).map_err(|_| PoolError::MathOverflow)?;
                get_fee_in_period(self.cliff_fee_numerator, self.reduction_factor, period)
            }
            BaseFeeMode::RateLimiter => Err(PoolError::TypeCastFailed.into()),
        }
    }

    fn get_base_fee_numerator(&self, current_point: u64, activation_point: u64) -> Result<u64> {
        if self.period_frequency == 0 {
            return Ok(self.cliff_fee_numerator);
        }
        let period = current_point
            .safe_sub(activation_point)?
            .safe_div(self.period_frequency)?;
        self.get_base_fee_numerator_by_period(period)
    }
}

impl BaseFeeHandler for FeeScheduler {
    fn get_base_fee_numerator_from_included_fee_amount(
        &self,
        current_point: u64,
        activation_point: u64,
        _trade_direction: TradeDirection,
        _included_fee_amount: u64,
    ) -> Result<u64> {
        self.get_base_fee_numerator(current_point, activation_point)
    }

    fn get_base_fee_numerator_from_excluded_fee_amount(
        &self,
        current_point: u64,
        activation_point: u64,
        _trade_direction: TradeDirection,
        _excluded_fee_amount: u64,
    ) -> Result<u64> {
        self.get_base_fee_numerator(current_point, activation_point)
    }

    fn get_min_base_fee_numerator(&self) -> Result<u64> {
        self.get_base_fee_numerator_by_period(self.number_of_period.into())
    }
}

/// With `x0` the reference amount, `c` the cliff fee and `i` the fee increment,
/// each further `x0` of input pays `i` more than the one before it, up to the
/// max fee.
#[derive(Debug, Clone, Copy)]
pub struct FeeRateLimiter {
    pub cliff_fee_numerator: u64,
    pub fee_increment_bps: u16,
    pub max_limiter_duration: u64,
    pub reference_amount: u64,
}

impl FeeRateLimiter {
    /// Only buys are limited, until `max_limiter_duration` after activation.
    pub fn is_rate_limiter_applied(
        &self,
        current_point: u64,
        activation_point: u64,
        trade_direction: TradeDirection,
    ) -> Result<bool> {
        if self.reference_amount == 0
            && self.max_limiter_duration == 0
            && self.fee_increment_bps == 0
        {
            return Ok(false);
        }
        if trade_direction == TradeDirection::BaseToQuote {
            return Ok(false);
        }
        let last_effective_rate_limiter_point =
            u128::from(activation_point).safe_add(self.max_limiter_duration.into())?;
        Ok(u128::from(current_point) <= last_effective_rate_limiter_point)
    }

    fn get_fee_increment_numerator(&self) -> Result<u64> {
        to_numerator(self.fee_increment_bps.into(), FEE_DENOMINATOR.into())
    }

    fn get_max_index(&self) -> Result<u64> {
        let delta_numerator = MAX_FEE_NUMERATOR.safe_sub(self.cliff_fee_numerator)?;
        Ok(delta_numerator.safe_div(self.get_fee_increment_numerator()?)?)
    }

    /// The amounts at which the fee stops growing, capped at `u64::MAX`.
    fn get_checked_amounts(&self) -> Result<(u64, u64, bool)> {
        let max_index = self.get_max_index()?;
        let x0 = U256::from(self.reference_amount);
        let max_index_input_amount = (U256::from(max_index) + U256::ONE) * x0;
        if max_index_input_amount <= U256::from(u64::MAX) {
            let checked_included_fee_amount = max_index_input_amount
                .try_into()
                .map_err(|_| PoolError::TypeCastFailed)?;
            let checked_output_amount =
                self.get_excluded_fee_amount(checked_included_fee_amount)?;
            Ok((checked_output_amount, checked_included_fee_amount, false))
        } else {
            let checked_excluded_fee_amount = self.get_excluded_fee_amount(u64::MAX)?;
            Ok((checked_excluded_fee_amount, u64::MAX, true))
        }
    }

    fn get_excluded_fee_amount(&self, included_fee_amount: u64) -> Result<u64> {
        let fee_numerator = self.get_fee_numerator_from_included_fee_amount(included_fee_amount)?;
        let (excluded_fee_amount, _fee) =
            PoolFeesConfig::get_excluded_fee_amount(fee_numerator, included_fee_amount)?;
        Ok(excluded_fee_amount)
    }

    pub fn get_fee_numerator_from_included_fee_amount(&self, input_amount: u64) -> Result<u64> {
        if input_amount <= self.reference_amount {
            return Ok(self.cliff_fee_numerator);
        }

        let c = U256::from(self.cliff_fee_numerator);
        let exceeded_amount = input_amount.safe_sub(self.reference_amount)?;
        let a = U256::from(exceeded_amount.safe_div(self.reference_amount)?);
        let b = U256::from(exceeded_amount % self.reference_amount);
        let max_index = U256::from(self.get_max_index()?);
        let i = U256::from(self.get_fee_increment_numerator()?);
        let x0 = U256::from(self.reference_amount);
        let one = U256::ONE;
        let two = U256::from(2);

        // U256 holds every intermediate value of u64 inputs.
        let trading_fee_numerator = if a < max_index {
            let numerator_1 = c + c * a + i * a * (a + one) / two;
            let numerator_2 = c + i * (a + one);
            x0 * numerator_1 + b * numerator_2
        } else {
            let numerator_1 = c + c * max_index + i * max_index * (max_index + one) / two;
            let numerator_2 = U256::from(MAX_FEE_NUMERATOR);
            let left_amount = (a - max_index) * x0 + b;
            x0 * numerator_1 + left_amount * numerator_2
        };

        let denominator = U256::from(FEE_DENOMINATOR);
        let trading_fee = (trading_fee_numerator + denominator - one) / denominator;
        let trading_fee = trading_fee
            .try_into()
            .map_err(|_| PoolError::TypeCastFailed)?;

        safe_mul_div_cast_u64(trading_fee, FEE_DENOMINATOR, input_amount, Rounding::Up)
    }

    /// The fee numerator of an exact-out swap. It is solved from the amount
    /// after the fee, so it can differ slightly from the fee that the same
    /// amounts pay on an exact-in swap.
    pub fn get_fee_numerator_from_excluded_fee_amount(
        &self,
        excluded_fee_amount: u64,
    ) -> Result<u64> {
        let excluded_fee_reference_amount = self.get_excluded_fee_amount(self.reference_amount)?;
        if excluded_fee_amount <= excluded_fee_reference_amount {
            return Ok(self.cliff_fee_numerator);
        }
        let (checked_excluded_fee_amount, checked_included_fee_amount, is_overflow) =
            self.get_checked_amounts()?;
        if excluded_fee_amount == checked_excluded_fee_amount {
            return self.get_fee_numerator_from_included_fee_amount(checked_included_fee_amount);
        }

        let included_fee_amount = if excluded_fee_amount < checked_excluded_fee_amount {
            let two = U256::from(2);
            let four = U256::from(4);
            // With `ex` the excluded fee amount, `d` the fee denominator and
            // `input_amount = x0 + a * x0`:
            //   ex = input_amount - input_amount * (c + i * (input_amount / x0 - 1) / 2) / d
            // which is the quadratic
            //   i * input_amount^2 - (2 * d * x0 + i * x0 - 2 * c * x0) * input_amount
            //       + 2 * ex * d * x0 = 0
            let i = U256::from(self.get_fee_increment_numerator()?);
            let x0 = U256::from(self.reference_amount);
            let d = U256::from(FEE_DENOMINATOR);
            let c = U256::from(self.cliff_fee_numerator);
            let ex = U256::from(excluded_fee_amount);

            let x = i;
            let y = two * d * x0 + i * x0 - two * c * x0;
            let z = two * ex * d * x0;

            let included_fee_amount =
                (y - sqrt_u256(y * y - four * x * z).ok_or(PoolError::MathOverflow)?) / (two * x);
            let a_plus_one = included_fee_amount.safe_div(x0)?;

            let first_excluded_fee_amount = self.get_excluded_fee_amount(
                included_fee_amount
                    .try_into()
                    .map_err(|_| PoolError::TypeCastFailed)?,
            )?;
            let excluded_fee_remaining_amount =
                excluded_fee_amount.safe_sub(first_excluded_fee_amount)?;

            let remaining_amount_fee_numerator = c + i * a_plus_one;
            let (included_fee_remaining_amount, _) = PoolFeesConfig::get_included_fee_amount(
                remaining_amount_fee_numerator
                    .try_into()
                    .map_err(|_| PoolError::TypeCastFailed)?,
                excluded_fee_remaining_amount,
            )?;

            included_fee_amount
                .safe_add(U256::from(included_fee_remaining_amount))?
                .try_into()
                .map_err(|_| PoolError::TypeCastFailed)?
        } else {
            if is_overflow {
                return Err(PoolError::MathOverflow.into());
            }
            let excluded_fee_remaining_amount =
                excluded_fee_amount.safe_sub(checked_excluded_fee_amount)?;
            // The rest of the amount pays the max fee.
            let (included_fee_remaining_amount, _) = PoolFeesConfig::get_included_fee_amount(
                MAX_FEE_NUMERATOR,
                excluded_fee_remaining_amount,
            )?;
            included_fee_remaining_amount.safe_add(checked_included_fee_amount)?
        };

        let trading_fee = included_fee_amount.safe_sub(excluded_fee_amount)?;
        let fee_numerator = safe_mul_div_cast_u64(
            trading_fee,
            FEE_DENOMINATOR,
            included_fee_amount,
            Rounding::Up,
        )?;
        require!(
            fee_numerator >= self.cliff_fee_numerator,
            PoolError::UndeterminedError
        );
        Ok(fee_numerator)
    }
}

impl BaseFeeHandler for FeeRateLimiter {
    fn get_base_fee_numerator_from_included_fee_amount(
        &self,
        current_point: u64,
        activation_point: u64,
        trade_direction: TradeDirection,
        included_fee_amount: u64,
    ) -> Result<u64> {
        if self.is_rate_limiter_applied(current_point, activation_point, trade_direction)? {
            self.get_fee_numerator_from_included_fee_amount(included_fee_amount)
        } else {
            Ok(self.cliff_fee_numerator)
        }
    }

    fn get_base_fee_numerator_from_excluded_fee_amount(
        &self,
        current_point: u64,
        activation_point: u64,
        trade_direction: TradeDirection,
        excluded_fee_amount: u64,
    ) -> Result<u64> {
        if self.is_rate_limiter_applied(current_point, activation_point, trade_direction)? {
            self.get_fee_numerator_from_excluded_fee_amount(excluded_fee_amount)
        } else {
            Ok(self.cliff_fee_numerator)
        }
    }

    fn get_min_base_fee_numerator(&self) -> Result<u64> {
        Ok(self.cliff_fee_numerator)
    }
}
