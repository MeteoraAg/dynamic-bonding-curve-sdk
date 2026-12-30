//! Methods from the program's state impls, attached to the `declare_program!`
//! generated account/types structs.
use anchor_lang::prelude::*;
use ruint::aliases::U256;

use crate::*;

struct SwapAmountFromInput {
    amount_left: u64,
    output_amount: u64,
    next_sqrt_price: u128,
}

struct SwapAmountFromOutput {
    amount_in: u64,
    next_sqrt_price: u128,
}

impl PoolConfig {
    pub fn get_collect_fee_mode(&self) -> Result<CollectFeeMode> {
        CollectFeeMode::try_from(self.collect_fee_mode)
            .map_err(|_| PoolError::InvalidCollectFeeMode.into())
    }

    pub fn is_first_swap_with_min_fee_enabled(&self) -> bool {
        self.enable_first_swap_with_min_fee == 1
    }
}

impl PoolState {
    pub fn is_curve_complete(&self, migration_quote_threshold: u64) -> bool {
        self.quote_reserve >= migration_quote_threshold
    }

    pub fn is_first_swap(&self) -> bool {
        self.has_swap == 0
    }

    pub fn get_swap_result_from_exact_input(
        &self,
        config: &PoolConfig,
        amount_in: u64,
        fee_mode: &FeeMode,
        trade_direction: TradeDirection,
        current_point: u64,
        eligible_for_first_swap_with_min_fee: bool,
    ) -> Result<SwapResult2> {
        let mut actual_protocol_fee = 0;
        let mut actual_trading_fee = 0;
        let mut actual_referral_fee = 0;

        let trade_fee_numerator = if eligible_for_first_swap_with_min_fee {
            config.pool_fees.get_min_base_fee_numerator()?
        } else {
            config
                .pool_fees
                .get_total_fee_numerator_from_included_fee_amount(
                    &self.volatility_tracker,
                    current_point,
                    self.activation_point,
                    amount_in,
                    trade_direction,
                )?
        };

        let actual_amount_in = if fee_mode.fees_on_input {
            let FeeOnAmountResult {
                amount,
                protocol_fee,
                trading_fee,
                referral_fee,
            } = config.pool_fees.get_fee_on_amount(
                trade_fee_numerator,
                amount_in,
                fee_mode.has_referral,
            )?;

            actual_protocol_fee = protocol_fee;
            actual_trading_fee = trading_fee;
            actual_referral_fee = referral_fee;

            amount
        } else {
            amount_in
        };

        let SwapAmountFromInput {
            output_amount,
            next_sqrt_price,
            amount_left,
        } = match trade_direction {
            TradeDirection::BaseToQuote => {
                self.calculate_base_to_quote_from_amount_in(config, actual_amount_in)?
            }
            TradeDirection::QuoteToBase => self.calculate_quote_to_base_from_amount_in(
                config,
                actual_amount_in,
                config.migration_sqrt_price,
            )?,
        };

        require!(amount_left == 0, PoolError::InsufficientLiquidity);

        let actual_amount_out = if fee_mode.fees_on_input {
            output_amount
        } else {
            let FeeOnAmountResult {
                amount,
                protocol_fee,
                trading_fee,
                referral_fee,
            } = config.pool_fees.get_fee_on_amount(
                trade_fee_numerator,
                output_amount,
                fee_mode.has_referral,
            )?;

            actual_trading_fee = trading_fee;
            actual_protocol_fee = protocol_fee;
            actual_referral_fee = referral_fee;

            amount
        };

        Ok(SwapResult2 {
            amount_left,
            included_fee_input_amount: amount_in,
            excluded_fee_input_amount: actual_amount_in,
            output_amount: actual_amount_out,
            next_sqrt_price,
            trading_fee: actual_trading_fee,
            protocol_fee: actual_protocol_fee,
            referral_fee: actual_referral_fee,
        })
    }

    /// A buy stops at the migration price and a sell at the start price.
    pub fn get_swap_result_from_partial_input(
        &self,
        config: &PoolConfig,
        amount_in: u64,
        fee_mode: &FeeMode,
        trade_direction: TradeDirection,
        current_point: u64,
        eligible_for_first_swap_with_min_fee: bool,
    ) -> Result<SwapResult2> {
        let mut actual_protocol_fee = 0;
        let mut actual_trading_fee = 0;
        let mut actual_referral_fee = 0;

        let trade_fee_numerator = if eligible_for_first_swap_with_min_fee {
            config.pool_fees.get_min_base_fee_numerator()?
        } else {
            config
                .pool_fees
                .get_total_fee_numerator_from_included_fee_amount(
                    &self.volatility_tracker,
                    current_point,
                    self.activation_point,
                    amount_in,
                    trade_direction,
                )?
        };

        let mut actual_amount_in = if fee_mode.fees_on_input {
            let FeeOnAmountResult {
                amount,
                protocol_fee,
                trading_fee,
                referral_fee,
            } = config.pool_fees.get_fee_on_amount(
                trade_fee_numerator,
                amount_in,
                fee_mode.has_referral,
            )?;

            actual_protocol_fee = protocol_fee;
            actual_trading_fee = trading_fee;
            actual_referral_fee = referral_fee;

            amount
        } else {
            amount_in
        };

        let SwapAmountFromInput {
            output_amount,
            next_sqrt_price,
            amount_left,
        } = match trade_direction {
            TradeDirection::BaseToQuote => {
                self.calculate_base_to_quote_from_amount_in(config, actual_amount_in)?
            }
            TradeDirection::QuoteToBase => self.calculate_quote_to_base_from_amount_in(
                config,
                actual_amount_in,
                config.migration_sqrt_price,
            )?,
        };

        let included_fee_input_amount = if amount_left != 0 {
            actual_amount_in = actual_amount_in.safe_sub(amount_left)?;
            if fee_mode.fees_on_input {
                let trade_fee_numerator = if eligible_for_first_swap_with_min_fee {
                    config.pool_fees.get_min_base_fee_numerator()?
                } else {
                    config
                        .pool_fees
                        .get_total_fee_numerator_from_excluded_fee_amount(
                            &self.volatility_tracker,
                            current_point,
                            self.activation_point,
                            actual_amount_in,
                            trade_direction,
                        )?
                };

                let (included_fee_input_amount, fee_amount) =
                    PoolFeesConfig::get_included_fee_amount(trade_fee_numerator, actual_amount_in)?;

                let SplitFees {
                    trading_fee,
                    protocol_fee,
                    referral_fee,
                } = config
                    .pool_fees
                    .split_fees(fee_amount, fee_mode.has_referral)?;

                actual_trading_fee = trading_fee;
                actual_protocol_fee = protocol_fee;
                actual_referral_fee = referral_fee;

                included_fee_input_amount
            } else {
                actual_amount_in
            }
        } else {
            amount_in
        };

        let actual_amount_out = if fee_mode.fees_on_input {
            output_amount
        } else {
            let FeeOnAmountResult {
                amount,
                protocol_fee,
                trading_fee,
                referral_fee,
            } = config.pool_fees.get_fee_on_amount(
                trade_fee_numerator,
                output_amount,
                fee_mode.has_referral,
            )?;

            actual_protocol_fee = protocol_fee;
            actual_trading_fee = trading_fee;
            actual_referral_fee = referral_fee;

            amount
        };

        Ok(SwapResult2 {
            amount_left,
            included_fee_input_amount,
            excluded_fee_input_amount: actual_amount_in,
            output_amount: actual_amount_out,
            next_sqrt_price,
            trading_fee: actual_trading_fee,
            protocol_fee: actual_protocol_fee,
            referral_fee: actual_referral_fee,
        })
    }

    pub fn get_swap_result_from_exact_output(
        &self,
        config: &PoolConfig,
        amount_out: u64,
        fee_mode: &FeeMode,
        trade_direction: TradeDirection,
        current_point: u64,
        eligible_for_first_swap_with_min_fee: bool,
    ) -> Result<SwapResult2> {
        let mut actual_protocol_fee = 0;
        let mut actual_trading_fee = 0;
        let mut actual_referral_fee = 0;

        let included_fee_out_amount = if fee_mode.fees_on_input {
            amount_out
        } else {
            let trade_fee_numerator = if eligible_for_first_swap_with_min_fee {
                config.pool_fees.get_min_base_fee_numerator()?
            } else {
                config
                    .pool_fees
                    .get_total_fee_numerator_from_excluded_fee_amount(
                        &self.volatility_tracker,
                        current_point,
                        self.activation_point,
                        amount_out,
                        trade_direction,
                    )?
            };

            let (included_fee_out_amount, fee_amount) =
                PoolFeesConfig::get_included_fee_amount(trade_fee_numerator, amount_out)?;

            let SplitFees {
                trading_fee,
                protocol_fee,
                referral_fee,
            } = config
                .pool_fees
                .split_fees(fee_amount, fee_mode.has_referral)?;

            actual_trading_fee = trading_fee;
            actual_protocol_fee = protocol_fee;
            actual_referral_fee = referral_fee;
            included_fee_out_amount
        };

        let SwapAmountFromOutput {
            amount_in,
            next_sqrt_price,
        } = match trade_direction {
            TradeDirection::BaseToQuote => {
                self.calculate_base_to_quote_from_amount_out(config, included_fee_out_amount)?
            }
            TradeDirection::QuoteToBase => {
                self.calculate_quote_to_base_from_amount_out(config, included_fee_out_amount)?
            }
        };

        require!(
            next_sqrt_price <= config.migration_sqrt_price,
            PoolError::InsufficientLiquidity
        );

        let included_fee_input_amount = if fee_mode.fees_on_input {
            let trade_fee_numerator = if eligible_for_first_swap_with_min_fee {
                config.pool_fees.get_min_base_fee_numerator()?
            } else {
                config
                    .pool_fees
                    .get_total_fee_numerator_from_excluded_fee_amount(
                        &self.volatility_tracker,
                        current_point,
                        self.activation_point,
                        amount_in,
                        trade_direction,
                    )?
            };

            let (included_fee_in_amount, fee_amount) =
                PoolFeesConfig::get_included_fee_amount(trade_fee_numerator, amount_in)?;

            let SplitFees {
                trading_fee,
                protocol_fee,
                referral_fee,
            } = config
                .pool_fees
                .split_fees(fee_amount, fee_mode.has_referral)?;

            actual_trading_fee = trading_fee;
            actual_protocol_fee = protocol_fee;
            actual_referral_fee = referral_fee;
            included_fee_in_amount
        } else {
            amount_in
        };

        Ok(SwapResult2 {
            amount_left: 0,
            included_fee_input_amount,
            excluded_fee_input_amount: amount_in,
            output_amount: amount_out,
            next_sqrt_price,
            trading_fee: actual_trading_fee,
            protocol_fee: actual_protocol_fee,
            referral_fee: actual_referral_fee,
        })
    }

    // Segment `i + 1` of the curve runs from `curve[i]` to `curve[i + 1]`, and
    // segment 0 from `sqrt_start_price` to `curve[0]`.
    fn calculate_base_to_quote_from_amount_in(
        &self,
        config: &PoolConfig,
        amount_in: u64,
    ) -> Result<SwapAmountFromInput> {
        let mut total_output_amount = 0u64;
        let mut current_sqrt_price = self.sqrt_price;
        let mut amount_left = amount_in;
        for i in (0..config.curve.len() - 1).rev() {
            if config.curve[i].sqrt_price == 0 || config.curve[i].liquidity == 0 {
                continue;
            }
            if config.curve[i].sqrt_price < current_sqrt_price {
                let max_amount_in = get_delta_amount_base_unsigned_256(
                    config.curve[i].sqrt_price,
                    current_sqrt_price,
                    config.curve[i + 1].liquidity,
                    Rounding::Up,
                )?;
                if U256::from(amount_left) < max_amount_in {
                    let next_sqrt_price = get_next_sqrt_price_from_input(
                        current_sqrt_price,
                        config.curve[i + 1].liquidity,
                        amount_left,
                        true,
                    )?;

                    let output_amount = get_delta_amount_quote_unsigned(
                        next_sqrt_price,
                        current_sqrt_price,
                        config.curve[i + 1].liquidity,
                        Rounding::Down,
                    )?;
                    total_output_amount = total_output_amount.safe_add(output_amount)?;
                    current_sqrt_price = next_sqrt_price;
                    amount_left = 0;
                    break;
                } else {
                    let next_sqrt_price = config.curve[i].sqrt_price;
                    let output_amount = get_delta_amount_quote_unsigned(
                        next_sqrt_price,
                        current_sqrt_price,
                        config.curve[i + 1].liquidity,
                        Rounding::Down,
                    )?;
                    total_output_amount = total_output_amount.safe_add(output_amount)?;
                    current_sqrt_price = next_sqrt_price;
                    amount_left = amount_left.safe_sub(
                        max_amount_in
                            .try_into()
                            .map_err(|_| PoolError::TypeCastFailed)?,
                    )?;
                }
            }
        }
        if amount_left != 0 {
            let mut next_sqrt_price = get_next_sqrt_price_from_input(
                current_sqrt_price,
                config.curve[0].liquidity,
                amount_left,
                true,
            )?;

            if next_sqrt_price < config.sqrt_start_price {
                next_sqrt_price = config.sqrt_start_price;
                let amount_in = get_delta_amount_base_unsigned(
                    next_sqrt_price,
                    current_sqrt_price,
                    config.curve[0].liquidity,
                    Rounding::Up,
                )?;
                amount_left = amount_left.safe_sub(amount_in)?;
            } else {
                amount_left = 0;
            }

            let output_amount = get_delta_amount_quote_unsigned(
                next_sqrt_price,
                current_sqrt_price,
                config.curve[0].liquidity,
                Rounding::Down,
            )?;
            total_output_amount = total_output_amount.safe_add(output_amount)?;
            current_sqrt_price = next_sqrt_price;
        }

        Ok(SwapAmountFromInput {
            amount_left,
            output_amount: total_output_amount,
            next_sqrt_price: current_sqrt_price,
        })
    }

    fn calculate_quote_to_base_from_amount_in(
        &self,
        config: &PoolConfig,
        amount_in: u64,
        stop_sqrt_price: u128,
    ) -> Result<SwapAmountFromInput> {
        let mut total_output_amount = 0u64;
        let mut current_sqrt_price = self.sqrt_price;
        let mut amount_left = amount_in;
        for i in 0..config.curve.len() {
            if config.curve[i].sqrt_price == 0 || config.curve[i].liquidity == 0 {
                break;
            }
            let reference_sqrt_price = stop_sqrt_price.min(config.curve[i].sqrt_price);
            if reference_sqrt_price > current_sqrt_price {
                let max_amount_in = get_delta_amount_quote_unsigned_256(
                    current_sqrt_price,
                    reference_sqrt_price,
                    config.curve[i].liquidity,
                    Rounding::Up,
                )?;
                if U256::from(amount_left) < max_amount_in {
                    let next_sqrt_price = get_next_sqrt_price_from_input(
                        current_sqrt_price,
                        config.curve[i].liquidity,
                        amount_left,
                        false,
                    )?;

                    let output_amount = get_delta_amount_base_unsigned(
                        current_sqrt_price,
                        next_sqrt_price,
                        config.curve[i].liquidity,
                        Rounding::Down,
                    )?;
                    total_output_amount = total_output_amount.safe_add(output_amount)?;
                    current_sqrt_price = next_sqrt_price;
                    amount_left = 0;
                    break;
                } else {
                    let next_sqrt_price = reference_sqrt_price;
                    let output_amount = get_delta_amount_base_unsigned(
                        current_sqrt_price,
                        next_sqrt_price,
                        config.curve[i].liquidity,
                        Rounding::Down,
                    )?;
                    total_output_amount = total_output_amount.safe_add(output_amount)?;
                    current_sqrt_price = next_sqrt_price;
                    amount_left = amount_left.safe_sub(
                        max_amount_in
                            .try_into()
                            .map_err(|_| PoolError::TypeCastFailed)?,
                    )?;
                    if next_sqrt_price == stop_sqrt_price {
                        break;
                    }
                }
            }
        }

        Ok(SwapAmountFromInput {
            amount_left,
            output_amount: total_output_amount,
            next_sqrt_price: current_sqrt_price,
        })
    }

    fn calculate_base_to_quote_from_amount_out(
        &self,
        config: &PoolConfig,
        amount_out: u64,
    ) -> Result<SwapAmountFromOutput> {
        let mut current_sqrt_price = self.sqrt_price;
        let mut amount_left = amount_out;
        let mut total_amount_in = 0u64;
        for i in (0..config.curve.len() - 1).rev() {
            if config.curve[i].sqrt_price == 0 || config.curve[i].liquidity == 0 {
                continue;
            }
            if config.curve[i].sqrt_price < current_sqrt_price {
                let max_amount_out = get_delta_amount_quote_unsigned_256(
                    config.curve[i].sqrt_price,
                    current_sqrt_price,
                    config.curve[i + 1].liquidity,
                    Rounding::Down,
                )?;
                if U256::from(amount_left) < max_amount_out {
                    let next_sqrt_price = get_next_sqrt_price_from_output(
                        current_sqrt_price,
                        config.curve[i + 1].liquidity,
                        amount_left,
                        true,
                    )?;

                    let in_amount = get_delta_amount_base_unsigned(
                        next_sqrt_price,
                        current_sqrt_price,
                        config.curve[i + 1].liquidity,
                        Rounding::Up,
                    )?;
                    total_amount_in = total_amount_in.safe_add(in_amount)?;
                    current_sqrt_price = next_sqrt_price;
                    amount_left = 0;
                    break;
                } else {
                    let next_sqrt_price = config.curve[i].sqrt_price;
                    let in_amount = get_delta_amount_base_unsigned(
                        next_sqrt_price,
                        current_sqrt_price,
                        config.curve[i + 1].liquidity,
                        Rounding::Up,
                    )?;
                    total_amount_in = total_amount_in.safe_add(in_amount)?;
                    current_sqrt_price = next_sqrt_price;
                    amount_left = amount_left.safe_sub(
                        max_amount_out
                            .try_into()
                            .map_err(|_| PoolError::TypeCastFailed)?,
                    )?;
                }
            }
        }
        if amount_left != 0 {
            let max_amount_out = get_delta_amount_quote_unsigned_256(
                config.sqrt_start_price,
                current_sqrt_price,
                config.curve[0].liquidity,
                Rounding::Down,
            )?;
            require!(
                U256::from(amount_left) <= max_amount_out,
                PoolError::InsufficientLiquidity
            );
            let next_sqrt_price = get_next_sqrt_price_from_output(
                current_sqrt_price,
                config.curve[0].liquidity,
                amount_left,
                true,
            )?;
            require!(
                next_sqrt_price >= config.sqrt_start_price,
                PoolError::InsufficientLiquidity
            );
            let in_amount = get_delta_amount_base_unsigned(
                next_sqrt_price,
                current_sqrt_price,
                config.curve[0].liquidity,
                Rounding::Up,
            )?;
            total_amount_in = total_amount_in.safe_add(in_amount)?;
            current_sqrt_price = next_sqrt_price;
        }

        Ok(SwapAmountFromOutput {
            amount_in: total_amount_in,
            next_sqrt_price: current_sqrt_price,
        })
    }

    fn calculate_quote_to_base_from_amount_out(
        &self,
        config: &PoolConfig,
        amount_out: u64,
    ) -> Result<SwapAmountFromOutput> {
        let mut total_input_amount = 0u64;
        let mut amount_left = amount_out;
        let mut current_sqrt_price = self.sqrt_price;

        for i in 0..config.curve.len() {
            if config.curve[i].sqrt_price == 0 || config.curve[i].liquidity == 0 {
                break;
            }
            if config.curve[i].sqrt_price > current_sqrt_price {
                let max_amount_out = get_delta_amount_base_unsigned_256(
                    current_sqrt_price,
                    config.curve[i].sqrt_price,
                    config.curve[i].liquidity,
                    Rounding::Down,
                )?;
                if U256::from(amount_left) < max_amount_out {
                    let next_sqrt_price = get_next_sqrt_price_from_output(
                        current_sqrt_price,
                        config.curve[i].liquidity,
                        amount_left,
                        false,
                    )?;

                    let input_amount = get_delta_amount_quote_unsigned(
                        current_sqrt_price,
                        next_sqrt_price,
                        config.curve[i].liquidity,
                        Rounding::Up,
                    )?;

                    total_input_amount = total_input_amount.safe_add(input_amount)?;
                    current_sqrt_price = next_sqrt_price;
                    amount_left = 0;
                    break;
                } else {
                    let next_sqrt_price = config.curve[i].sqrt_price;
                    let input_amount = get_delta_amount_quote_unsigned(
                        current_sqrt_price,
                        next_sqrt_price,
                        config.curve[i].liquidity,
                        Rounding::Up,
                    )?;
                    total_input_amount = total_input_amount.safe_add(input_amount)?;
                    current_sqrt_price = next_sqrt_price;
                    amount_left = amount_left.safe_sub(
                        max_amount_out
                            .try_into()
                            .map_err(|_| PoolError::TypeCastFailed)?,
                    )?;
                }
            }
        }

        require!(amount_left == 0, PoolError::AmountLeftIsNotZero);

        Ok(SwapAmountFromOutput {
            amount_in: total_input_amount,
            next_sqrt_price: current_sqrt_price,
        })
    }
}

impl PoolFeesConfig {
    pub fn get_total_fee_numerator_from_included_fee_amount(
        &self,
        volatility_tracker: &VolatilityTracker,
        current_point: u64,
        activation_point: u64,
        included_fee_amount: u64,
        trade_direction: TradeDirection,
    ) -> Result<u64> {
        let base_fee_numerator = self
            .base_fee
            .get_base_fee_handler()?
            .get_base_fee_numerator_from_included_fee_amount(
                current_point,
                activation_point,
                trade_direction,
                included_fee_amount,
            )?;

        self.get_total_fee_numerator(base_fee_numerator, volatility_tracker)
    }

    pub fn get_total_fee_numerator_from_excluded_fee_amount(
        &self,
        volatility_tracker: &VolatilityTracker,
        current_point: u64,
        activation_point: u64,
        excluded_fee_amount: u64,
        trade_direction: TradeDirection,
    ) -> Result<u64> {
        let base_fee_numerator = self
            .base_fee
            .get_base_fee_handler()?
            .get_base_fee_numerator_from_excluded_fee_amount(
                current_point,
                activation_point,
                trade_direction,
                excluded_fee_amount,
            )?;

        self.get_total_fee_numerator(base_fee_numerator, volatility_tracker)
    }

    fn get_total_fee_numerator(
        &self,
        base_fee_numerator: u64,
        volatility_tracker: &VolatilityTracker,
    ) -> Result<u64> {
        let total_fee_numerator = self
            .dynamic_fee
            .get_variable_fee_numerator(volatility_tracker)?
            .safe_add(base_fee_numerator.into())?;

        u64::try_from(total_fee_numerator.min(MAX_FEE_NUMERATOR.into()))
            .map_err(|_| PoolError::TypeCastFailed.into())
    }

    pub fn get_fee_on_amount(
        &self,
        trade_fee_numerator: u64,
        amount: u64,
        has_referral: bool,
    ) -> Result<FeeOnAmountResult> {
        let (amount, fee_amount) =
            PoolFeesConfig::get_excluded_fee_amount(trade_fee_numerator, amount)?;

        let SplitFees {
            trading_fee,
            protocol_fee,
            referral_fee,
        } = self.split_fees(fee_amount, has_referral)?;

        Ok(FeeOnAmountResult {
            amount,
            trading_fee,
            protocol_fee,
            referral_fee,
        })
    }

    pub fn get_excluded_fee_amount(
        trade_fee_numerator: u64,
        included_fee_amount: u64,
    ) -> Result<(u64, u64)> {
        let trading_fee: u64 = safe_mul_div_cast_u64(
            included_fee_amount,
            trade_fee_numerator,
            FEE_DENOMINATOR,
            Rounding::Up,
        )?;
        let excluded_fee_amount = included_fee_amount.safe_sub(trading_fee)?;
        Ok((excluded_fee_amount, trading_fee))
    }

    pub fn get_included_fee_amount(
        trade_fee_numerator: u64,
        excluded_fee_amount: u64,
    ) -> Result<(u64, u64)> {
        let included_fee_amount: u64 = safe_mul_div_cast_u64(
            excluded_fee_amount,
            FEE_DENOMINATOR,
            FEE_DENOMINATOR.safe_sub(trade_fee_numerator)?,
            Rounding::Up,
        )?;
        let fee_amount = included_fee_amount.safe_sub(excluded_fee_amount)?;
        Ok((included_fee_amount, fee_amount))
    }

    pub fn split_fees(&self, fee_amount: u64, has_referral: bool) -> Result<SplitFees> {
        let protocol_fee =
            safe_mul_div_cast_u64(fee_amount, PROTOCOL_FEE_PERCENT.into(), 100, Rounding::Down)?;

        let trading_fee: u64 = fee_amount.safe_sub(protocol_fee)?;

        let referral_fee = if has_referral {
            safe_mul_div_cast_u64(protocol_fee, HOST_FEE_PERCENT.into(), 100, Rounding::Down)?
        } else {
            0
        };

        let protocol_fee = protocol_fee.safe_sub(referral_fee)?;

        Ok(SplitFees {
            trading_fee,
            protocol_fee,
            referral_fee,
        })
    }

    pub fn get_min_base_fee_numerator(&self) -> Result<u64> {
        self.base_fee
            .get_base_fee_handler()?
            .get_min_base_fee_numerator()
    }
}

impl DynamicFeeConfig {
    pub fn is_dynamic_fee_enable(&self) -> bool {
        self.initialized != 0
    }

    pub fn get_variable_fee_numerator(
        &self,
        volatility_tracker: &VolatilityTracker,
    ) -> Result<u128> {
        if !self.is_dynamic_fee_enable() {
            return Ok(0);
        }

        let square_vfa_bin: u128 = volatility_tracker
            .volatility_accumulator
            .safe_mul(self.bin_step.into())?
            .checked_pow(2)
            .ok_or(PoolError::MathOverflow)?;

        let v_fee = square_vfa_bin.safe_mul(self.variable_fee_control.into())?;

        // Scaled from 1e20 to 1e9, rounded up.
        let scaled_v_fee = v_fee.safe_add(99_999_999_999)?.safe_div(100_000_000_000)?;

        Ok(scaled_v_fee)
    }
}
