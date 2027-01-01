package dbc

import (
	"math/big"

	"github.com/MeteoraAg/dynamic-bonding-curve-sdk/go/dynamicbondingcurve"
)

const (
	protocolFeePercent = 20
	// referralFeePercent is the referral's share of the protocol fee.
	referralFeePercent = 20

	// dynamicFeeScale divides the product of a dynamic fee's volatility terms.
	dynamicFeeScale = 100_000_000_000
	// The bin step that every dynamic fee has, in basis points and as Q64.64.
	dynamicFeeBinStep    = 1
	dynamicFeeBinStepQ64 = 1_844_674_407_370_955
)

// TradingFeeNumerator returns the fee a pool charges on a swap at currentPoint,
// over [FeeDenominator]: its base fee and dynamic fee, up to [MaxFeeNumerator].
// With a rate limiter it is the fee of a sell or of a small buy.
func TradingFeeNumerator(pool dynamicbondingcurve.PoolState, config dynamicbondingcurve.PoolConfigState, currentPoint uint64) (uint64, error) {
	baseFee, err := ConfigBaseFee(config)
	if err != nil {
		return 0, err
	}
	numerator, err := baseFee.Numerator(currentPoint, pool.ActivationPoint)
	if err != nil {
		return 0, err
	}
	return addDynamicFee(pool, config, bigU64(numerator)), nil
}

func addDynamicFee(pool dynamicbondingcurve.PoolState, config dynamicbondingcurve.PoolConfigState, baseFee *big.Int) uint64 {
	total := dynamicFeeNumerator(config.PoolFees.DynamicFee, pool.VolatilityTracker)
	return minBig(total.Add(total, baseFee), big.NewInt(MaxFeeNumerator)).Uint64()
}

// dynamicFeeNumerator returns control * (volatility * binStep)^2, scaled.
func dynamicFeeNumerator(fee dynamicbondingcurve.DynamicFeeConfig, tracker dynamicbondingcurve.VolatilityTracker) *big.Int {
	if fee.Initialized == 0 {
		return new(big.Int)
	}
	volatility := tracker.VolatilityAccumulator.BigInt()
	volatility.Mul(volatility, big.NewInt(int64(fee.BinStep)))
	square := volatility.Mul(volatility, volatility)
	return mulDiv(square, big.NewInt(int64(fee.VariableFeeControl)), big.NewInt(dynamicFeeScale), roundUp)
}

// feeSplit is where a trading fee goes. The partner and the creator share the
// trading part.
type feeSplit struct{ trading, protocol, referral uint64 }

func splitFee(fee uint64, hasReferral bool) (feeSplit, error) {
	protocol, err := mulDivU64(fee, protocolFeePercent, 100, roundDown)
	if err != nil {
		return feeSplit{}, err
	}
	split := feeSplit{trading: fee - protocol, protocol: protocol}
	if hasReferral {
		split.referral = percentOf(protocol, referralFeePercent)
		split.protocol -= split.referral
	}
	return split, nil
}

// excludeFee takes the fee out of an amount that includes it.
func excludeFee(amount, feeNumerator uint64) (rest, fee uint64, err error) {
	if fee, err = mulDivU64(amount, feeNumerator, FeeDenominator, roundUp); err != nil {
		return 0, 0, err
	}
	rest, err = subU64(amount, fee)
	return rest, fee, err
}

// includeFee returns the amount that leaves rest after the fee.
func includeFee(rest, feeNumerator uint64) (amount, fee uint64, err error) {
	if amount, err = mulDivU64(rest, FeeDenominator, FeeDenominator-feeNumerator, roundUp); err != nil {
		return 0, 0, err
	}
	return amount, amount - rest, nil
}
