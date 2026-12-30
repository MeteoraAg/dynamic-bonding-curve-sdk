//! Quote-vs-execution parity: set up a pool in LiteSVM with the real program
//! binary, quote each swap mode, execute `swap2`, and assert the quote matches
//! what the program did.

use crate::common::*;
use dynamic_bonding_curve_commons::dynamic_bonding_curve::types;
use dynamic_bonding_curve_commons::*;

fn spl_market(config_parameters: types::ConfigParameters) -> Market {
    create_market(BaseToken::Spl, QuoteToken::Spl, config_parameters)
}

#[test]
fn quotes_match_onchain_swaps_with_a_fee_scheduler() {
    for collect_fee_mode in COLLECT_FEE_MODES {
        for activation_type in [ActivationType::Slot, ActivationType::Timestamp] {
            for base_fee in [
                fee_scheduler(BaseFeeMode::FeeSchedulerLinear, 4 * ONE_PERCENT),
                fee_scheduler(BaseFeeMode::FeeSchedulerExponential, 1_000),
            ] {
                let mut market = spl_market(types::ConfigParameters {
                    activation_type: activation_type.into(),
                    ..config_parameters(collect_fee_mode, base_fee)
                });
                assert_quotes_match_over_time(&mut market);
            }
        }
    }
}

#[test]
fn quotes_match_onchain_swaps_with_a_dynamic_fee() {
    for collect_fee_mode in COLLECT_FEE_MODES {
        let mut parameters = config_parameters(collect_fee_mode, fixed_fee(ONE_PERCENT));
        parameters.pool_fees.dynamic_fee = Some(types::DynamicFeeParameters {
            bin_step: 1,
            bin_step_u128: 1844674407370955,
            filter_period: 10,
            decay_period: 120,
            reduction_factor: 5_000,
            max_volatility_accumulator: 14_460_000,
            variable_fee_control: 956,
        });
        let mut market = spl_market(parameters);

        assert_quotes_match_over_time(&mut market);
        market.assert_quote_matches_execution(buy(SwapMode::ExactIn, 300_000 * TOKEN));
        market.assert_quote_matches_execution(buy(SwapMode::ExactIn, 1_000 * TOKEN));

        let dynamic_fee = market.load_config().pool_fees.dynamic_fee;
        let volatility_tracker = market.load_pool().volatility_tracker;
        assert!(
            dynamic_fee
                .get_variable_fee_numerator(&volatility_tracker)
                .unwrap()
                > 0
        );
    }
}

#[test]
fn quotes_match_onchain_swaps_of_an_existing_rate_limiter_pool() {
    let reference_amount = 1_000 * TOKEN;
    for collect_fee_mode in COLLECT_FEE_MODES {
        for activation_type in [ActivationType::Slot, ActivationType::Timestamp] {
            let mut market = spl_market(types::ConfigParameters {
                activation_type: activation_type.into(),
                ..config_parameters(collect_fee_mode, fixed_fee(ONE_PERCENT))
            });
            let mut config = market.load_config();
            config.pool_fees.base_fee.base_fee_mode = BaseFeeMode::RateLimiter.into();
            config.pool_fees.base_fee.first_factor = 100;
            config.pool_fees.base_fee.second_factor = 300;
            config.pool_fees.base_fee.third_factor = reference_amount;
            market.store_config(&config);
            market.pass_instructions_sysvar = true;

            // Below and at the reference amount, above it, and past the amount
            // at which the fee stops growing.
            for amount in [
                reference_amount / 2,
                reference_amount,
                reference_amount + 1,
                25 * reference_amount + 777,
                120 * reference_amount,
            ] {
                for mode in [SwapMode::ExactIn, SwapMode::PartialFill] {
                    for referral in [false, true] {
                        market.assert_quote_matches_execution(Swap {
                            referral,
                            ..buy(mode, amount)
                        });
                    }
                }
            }
            for output in [500 * TOKEN, 5_000 * TOKEN, 30_000 * TOKEN] {
                market.assert_quote_matches_execution(buy(SwapMode::ExactOut, output));
            }
            for mode in SWAP_MODES {
                market.assert_quote_matches_execution(sell(mode, 2_000 * TOKEN));
            }

            let limited = market
                .quote(buy(SwapMode::ExactIn, 25 * reference_amount))
                .unwrap();
            advance_clock(&mut market.svm, 301);
            let after = market
                .assert_quote_matches_execution(buy(SwapMode::ExactIn, 25 * reference_amount));
            assert!(after.swap_result.trading_fee < limited.swap_result.trading_fee);
        }
    }
}

#[test]
fn quotes_match_onchain_swaps_across_curve_points() {
    for collect_fee_mode in COLLECT_FEE_MODES {
        for mode in SWAP_MODES {
            let mut market =
                spl_market(config_parameters(collect_fee_mode, fixed_fee(ONE_PERCENT)));
            let curve = market.load_config().curve;
            // Base out of an exact-out swap, quote in of the others.
            let amount = match mode {
                SwapMode::ExactOut => 350_000 * TOKEN,
                _ => 600_000 * TOKEN,
            };
            let bought = market.assert_quote_matches_execution(buy(mode, amount));
            assert!(bought.swap_result.next_sqrt_price > curve[1].sqrt_price);

            let amount = match mode {
                SwapMode::ExactOut => 300_000 * TOKEN,
                _ => bought.excluded_transfer_fee_amount_out * 9 / 10,
            };
            let sold = market.assert_quote_matches_execution(sell(mode, amount));
            assert!(sold.swap_result.next_sqrt_price < curve[0].sqrt_price);
        }
    }
}

#[test]
fn quotes_match_onchain_swaps_of_token_2022_pools() {
    for (base, quote) in [
        (BaseToken::Token2022, QuoteToken::Token2022),
        (BaseToken::TransferFee, QuoteToken::Spl),
        (BaseToken::Spl, QuoteToken::TransferFee),
        (BaseToken::TransferFee, QuoteToken::TransferFee),
        (BaseToken::TransferHook, QuoteToken::Spl),
    ] {
        for collect_fee_mode in COLLECT_FEE_MODES {
            let mut market = create_market(
                base,
                quote,
                config_parameters(collect_fee_mode, fixed_fee(ONE_PERCENT)),
            );
            for mode in SWAP_MODES {
                for referral in [false, true] {
                    let bought = market.assert_quote_matches_execution(Swap {
                        referral,
                        ..buy(mode, 5_000 * TOKEN + 567)
                    });
                    let sold = market.assert_quote_matches_execution(Swap {
                        referral,
                        ..sell(mode, 1_000 * TOKEN + 891)
                    });
                    assert_eq!(
                        bought.included_transfer_fee_amount_in
                            > bought.swap_result.included_fee_input_amount,
                        quote == QuoteToken::TransferFee
                    );
                    assert_eq!(
                        sold.included_transfer_fee_amount_in
                            > sold.swap_result.included_fee_input_amount,
                        base == BaseToken::TransferFee
                    );
                }
            }
        }
    }
}

#[test]
fn quote_partial_fill_stops_at_the_migration_threshold_and_completes_the_pool() {
    for (base, quote) in [
        (BaseToken::Spl, QuoteToken::Spl),
        (BaseToken::TransferFee, QuoteToken::TransferFee),
        (BaseToken::TransferHook, QuoteToken::Spl),
    ] {
        for collect_fee_mode in COLLECT_FEE_MODES {
            let mut market = create_market(
                base,
                quote,
                config_parameters(collect_fee_mode, fixed_fee(ONE_PERCENT)),
            );
            let migration_sqrt_price = market.load_config().migration_sqrt_price;
            let input = 3 * MIGRATION_QUOTE_THRESHOLD;

            market.assert_both_fail(
                buy(SwapMode::ExactIn, input),
                PoolError::InsufficientLiquidity,
            );
            let filled = market.assert_quote_matches_execution(Swap {
                referral: true,
                ..buy(SwapMode::PartialFill, input)
            });
            assert!(filled.swap_result.amount_left > 0);
            assert!(filled.included_transfer_fee_amount_in < input);
            assert_eq!(filled.swap_result.next_sqrt_price, migration_sqrt_price);
            assert!(market
                .load_pool()
                .is_curve_complete(MIGRATION_QUOTE_THRESHOLD));

            for mode in SWAP_MODES {
                for swap in [buy(mode, 1_000), sell(mode, 1_000)] {
                    market.assert_both_fail(swap, PoolError::PoolIsCompleted);
                }
                market.assert_both_fail(buy(mode, 0), PoolError::AmountIsZero);
            }
        }
    }
}

#[test]
fn quotes_stop_at_the_start_price() {
    for collect_fee_mode in COLLECT_FEE_MODES {
        let mut market = spl_market(config_parameters(collect_fee_mode, fixed_fee(ONE_PERCENT)));
        let start_price = market.load_config().sqrt_start_price;
        market.assert_quote_matches_execution(buy(SwapMode::ExactIn, 300_000 * TOKEN));
        // Selling back to the start price takes more base than the buy gave,
        // by the fee and the rounding.
        let base_account = market.swapper_token_account(true);
        market.set_token_amount(base_account, 500_000 * TOKEN);

        market.assert_both_fail(
            sell(SwapMode::ExactIn, 500_000 * TOKEN),
            PoolError::InsufficientLiquidity,
        );
        market.assert_both_fail(
            sell(SwapMode::ExactOut, 400_000 * TOKEN),
            PoolError::InsufficientLiquidity,
        );
        let filled =
            market.assert_quote_matches_execution(sell(SwapMode::PartialFill, 500_000 * TOKEN));
        assert!(filled.swap_result.amount_left > 0);
        assert_eq!(filled.swap_result.next_sqrt_price, start_price);
    }
}

#[test]
fn quote_exact_out_fails_past_the_migration_price() {
    for collect_fee_mode in COLLECT_FEE_MODES {
        let mut market = spl_market(config_parameters(collect_fee_mode, fixed_fee(ONE_PERCENT)));
        market.assert_both_fail(
            buy(SwapMode::ExactOut, 900_000 * TOKEN),
            PoolError::InsufficientLiquidity,
        );
        market.assert_both_fail(
            buy(SwapMode::ExactOut, 100_000_000 * TOKEN),
            PoolError::AmountLeftIsNotZero,
        );
    }
}

#[test]
fn quotes_fail_without_an_amount() {
    let mut market = spl_market(config_parameters(
        CollectFeeMode::QuoteToken,
        fixed_fee(ONE_PERCENT),
    ));
    for mode in SWAP_MODES {
        for swap in [buy(mode, 0), sell(mode, 0)] {
            market.assert_both_fail(swap, PoolError::AmountIsZero);
        }
    }
}

#[test]
fn quotes_match_the_first_swap_with_the_minimum_fee() {
    for collect_fee_mode in COLLECT_FEE_MODES {
        for mode in SWAP_MODES {
            for (enabled, referral) in [(true, false), (true, true), (false, false)] {
                let parameters = types::ConfigParameters {
                    enable_first_swap_with_min_fee: enabled,
                    ..config_parameters(
                        collect_fee_mode,
                        fee_scheduler(BaseFeeMode::FeeSchedulerLinear, 4 * ONE_PERCENT),
                    )
                };
                let mut market = create_config(BaseToken::Spl, QuoteToken::Spl, parameters);
                market.eligible_for_first_swap_with_min_fee = true;
                let swap = Swap {
                    referral,
                    ..buy(mode, 5_000 * TOKEN)
                };
                let first = market.assert_quote_matches_first_swap(swap);

                // 10% after the schedule's ten periods, 50% at its start.
                let result = first.swap_result;
                let fee = result.trading_fee + result.protocol_fee + result.referral_fee;
                let charged = result.excluded_fee_input_amount + fee;
                let base_fee_percent = match collect_fee_mode {
                    CollectFeeMode::QuoteToken => fee * 100 / charged,
                    CollectFeeMode::OutputToken => fee * 100 / (result.output_amount + fee),
                };
                let has_min_fee = enabled && !referral;
                assert!(base_fee_percent.abs_diff(if has_min_fee { 10 } else { 50 }) <= 1);

                market.pass_instructions_sysvar = true;
                market.assert_quote_matches_execution(swap);
            }
        }
    }
}
