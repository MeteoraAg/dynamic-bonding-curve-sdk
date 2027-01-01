package dbc

import (
	"fmt"
	"math"
	"math/big"
	"sort"

	bin "github.com/gagliardetto/binary"

	"github.com/MeteoraAg/dynamic-bonding-curve-sdk/go/dynamicbondingcurve"
)

const (
	dynamicFeeFilterPeriod    = 10
	dynamicFeeDecayPeriod     = 120
	dynamicFeeReductionFactor = 5_000
	// maxPriceChangeBps is both the default and the highest price change that a
	// dynamic fee is sized for.
	maxPriceChangeBps = 1_500
)

// FeeBpsToNumerator returns a fee in basis points as a numerator over
// [FeeDenominator]. It can be a fraction of a basis point, but not negative.
func FeeBpsToNumerator(feeBps float64) uint64 {
	return uint64(math.Round(feeBps*FeeDenominator)) / BasisPointMax
}

// FeeNumeratorToBps returns a fee numerator in whole basis points, rounded
// down.
func FeeNumeratorToBps(numerator uint64) uint16 {
	return uint16(numerator / (FeeDenominator / BasisPointMax))
}

// FixedBaseFee returns a base fee that stays the same.
func FixedBaseFee(feeBps float64) (BaseFee, error) {
	numerator, err := newFeeNumerator(feeBps)
	if err != nil {
		return BaseFee{}, err
	}
	fee := BaseFee{Mode: BaseFeeModeFeeSchedulerLinear, CliffFeeNumerator: numerator}
	return fee, fee.validate()
}

// FeeSchedulerParams describe a base fee that drops over time.
type FeeSchedulerParams struct {
	// Mode is the linear or the exponential fee scheduler.
	Mode                         BaseFeeMode
	StartingFeeBps, EndingFeeBps float64
	NumberOfPeriod               uint16
	// TotalDuration is in slots or seconds, by the activation type.
	TotalDuration uint64
}

// FeeSchedulerBaseFee returns a base fee that drops from the starting to the
// ending fee after a pool is created. It can stop a little above the ending fee,
// but not below.
func FeeSchedulerBaseFee(params FeeSchedulerParams) (BaseFee, error) {
	if params.NumberOfPeriod == 0 {
		return BaseFee{}, fmt.Errorf("%w: number of periods is 0", ErrInvalidParameter)
	}
	fee := BaseFee{
		Mode:            params.Mode,
		NumberOfPeriod:  params.NumberOfPeriod,
		PeriodFrequency: params.TotalDuration / uint64(params.NumberOfPeriod),
	}
	if err := fee.setRange(params.StartingFeeBps, params.EndingFeeBps); err != nil {
		return BaseFee{}, err
	}
	return fee, fee.validate()
}

// setRange makes the fee drop from one fee to another over its periods.
func (f *BaseFee) setRange(startingBps, endingBps float64) error {
	starting, err := newFeeNumerator(startingBps)
	if err != nil {
		return err
	}
	ending, err := newFeeNumerator(endingBps)
	if err != nil {
		return err
	}
	if ending >= starting {
		return fmt.Errorf("%w: ending fee of %g bps is not under the starting fee of %g bps", ErrInvalidParameter, endingBps, startingBps)
	}
	f.CliffFeeNumerator = starting
	f.ReductionFactor = f.reductionTo(ending)
	return nil
}

// reductionTo returns the largest step per period with which the schedule does
// not end below ending.
func (f BaseFee) reductionTo(ending uint64) uint64 {
	if f.Mode == BaseFeeModeFeeSchedulerLinear {
		return (f.CliffFeeNumerator - ending) / uint64(f.NumberOfPeriod)
	}
	tooLarge := sort.Search(BasisPointMax, func(reduction int) bool {
		f.ReductionFactor = uint64(reduction)
		lowest, err := f.MinNumerator()
		return err != nil || lowest < ending
	})
	return uint64(tooLarge - 1)
}

func newFeeNumerator(feeBps float64) (uint64, error) {
	if !(feeBps >= 0 && feeBps <= BasisPointMax) {
		return 0, fmt.Errorf("%w: fee of %g bps", ErrInvalidParameter, feeBps)
	}
	return FeeBpsToNumerator(feeBps), nil
}

// NewDynamicFee returns a dynamic fee that adds at most 20% of the base fee
// when the price moves by maxPriceChange basis points. A maxPriceChange of 0
// means 1500, which is also the highest. For a fee scheduler, take its ending
// fee as the base fee.
func NewDynamicFee(baseFeeBps float64, maxPriceChange uint16) (*dynamicbondingcurve.DynamicFeeParameters, error) {
	if maxPriceChange == 0 {
		maxPriceChange = maxPriceChangeBps
	}
	if maxPriceChange > maxPriceChangeBps {
		return nil, fmt.Errorf("%w: price change of %d bps is over %d", ErrInvalidParameter, maxPriceChange, maxPriceChangeBps)
	}
	baseFee, err := newFeeNumerator(baseFeeBps)
	if err != nil {
		return nil, err
	}
	if baseFee < MinFeeNumerator {
		return nil, fmt.Errorf("%w: base fee of %g bps is too low for a dynamic fee", ErrInvalidParameter, baseFeeBps)
	}
	sqrtRatio := sqrtQ64(big.NewRat(BasisPointMax+int64(maxPriceChange), BasisPointMax))
	// The price moves both ways, so the volatility covers twice the bins.
	bins := 2 * new(big.Int).Quo(sqrtRatio.Sub(sqrtRatio, oneQ64), big.NewInt(dynamicFeeBinStepQ64)).Uint64()
	if bins == 0 {
		return nil, fmt.Errorf("%w: price change of %d bps is less than a bin", ErrInvalidParameter, maxPriceChange)
	}
	volatility := bins * BasisPointMax
	square := bigU64(volatility * dynamicFeeBinStep)
	square.Mul(square, square)
	// The inverse of the fee that the volatility adds, which rounds up.
	control := new(big.Int).Mul(bigU64(baseFee*20/100), big.NewInt(dynamicFeeScale))
	control.Sub(control, big.NewInt(dynamicFeeScale-1)).Quo(control, square)
	if !control.IsUint64() || control.Uint64() > math.MaxUint32 {
		return nil, fmt.Errorf("%w: price change of %d bps is too small for the base fee", ErrInvalidParameter, maxPriceChange)
	}
	fee := &dynamicbondingcurve.DynamicFeeParameters{
		BinStep:                  dynamicFeeBinStep,
		BinStepU128:              bin.Uint128{Lo: dynamicFeeBinStepQ64},
		FilterPeriod:             dynamicFeeFilterPeriod,
		DecayPeriod:              dynamicFeeDecayPeriod,
		ReductionFactor:          dynamicFeeReductionFactor,
		MaxVolatilityAccumulator: uint32(volatility),
		VariableFeeControl:       uint32(control.Uint64()),
	}
	return fee, validateDynamicFee(fee)
}

// MigratedPoolFee is the trading fee of the migrated pool for
// [MigrationFeeOptionCustomizable].
type MigratedPoolFee struct {
	// FeeBps is the fee at the migration price, from 10 to 1000.
	FeeBps         uint16
	CollectFeeMode MigratedCollectFeeMode
	// CompoundingFeeBps is the share of the fee that a compounding pool adds to
	// its liquidity.
	CompoundingFeeBps uint16
	// HasDynamicFee adds a fee that follows the volatility.
	HasDynamicFee bool
	// Scheduler lowers the fee as the price rises. Without one the fee is fixed.
	Scheduler *MarketCapScheduler
}

// MarketCapScheduler describes a fee that drops as the price rises.
type MarketCapScheduler struct {
	// Mode is the linear or the exponential market cap scheduler.
	Mode           MigratedBaseFeeMode
	EndingFeeBps   float64
	NumberOfPeriod uint16
	// PriceMultiple is the price, as a multiple of the migration price, at which
	// the fee reaches the ending fee.
	PriceMultiple float64
	// ExpirationDuration is how long after the migration, in seconds, the fee
	// drops to the ending fee whatever the price is.
	ExpirationDuration uint32
}

func (s MarketCapScheduler) parameters(startingFeeBps uint16) (dynamicbondingcurve.MigratedPoolMarketCapFeeSchedulerParams, error) {
	none := dynamicbondingcurve.MigratedPoolMarketCapFeeSchedulerParams{}
	fee := BaseFee{NumberOfPeriod: s.NumberOfPeriod}
	switch s.Mode {
	case MigratedBaseFeeModeMarketCapSchedulerLinear:
		fee.Mode = BaseFeeModeFeeSchedulerLinear
	case MigratedBaseFeeModeMarketCapSchedulerExponential:
		fee.Mode = BaseFeeModeFeeSchedulerExponential
	default:
		return none, fmt.Errorf("%w: migrated base fee mode %d is not a market cap scheduler", ErrInvalidParameter, s.Mode)
	}
	if s.NumberOfPeriod == 0 {
		return none, fmt.Errorf("%w: number of periods is 0", ErrInvalidParameter)
	}
	if err := fee.setRange(float64(startingFeeBps), s.EndingFeeBps); err != nil {
		return none, err
	}
	// A period is a step in sqrt price.
	step := math.Floor((math.Sqrt(s.PriceMultiple) - 1) * BasisPointMax / float64(s.NumberOfPeriod))
	if !(step >= 1 && step <= math.MaxUint16) {
		return none, fmt.Errorf("%w: price multiple %g does not make %d price steps", ErrInvalidParameter, s.PriceMultiple, s.NumberOfPeriod)
	}
	return dynamicbondingcurve.MigratedPoolMarketCapFeeSchedulerParams{
		NumberOfPeriod:              s.NumberOfPeriod,
		SqrtPriceStepBps:            uint16(step),
		SchedulerExpirationDuration: s.ExpirationDuration,
		ReductionFactor:             fee.ReductionFactor,
	}, nil
}
