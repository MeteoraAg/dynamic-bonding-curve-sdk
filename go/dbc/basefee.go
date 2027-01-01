package dbc

import (
	"fmt"
	"math/big"

	"github.com/MeteoraAg/dynamic-bonding-curve-sdk/go/dynamicbondingcurve"
)

// BaseFee is the base fee schedule of a config. Fees are numerators over
// [FeeDenominator].
type BaseFee struct {
	Mode BaseFeeMode
	// CliffFeeNumerator is the fee at the start.
	CliffFeeNumerator uint64
	NumberOfPeriod    uint16
	// PeriodFrequency is the length of a period, in slots or seconds.
	PeriodFrequency uint64
	// ReductionFactor is the step per period: a fee numerator in the linear
	// mode, and basis points in the exponential one.
	ReductionFactor uint64
}

// ConfigBaseFee returns the base fee schedule of a config. That of a rate
// limiter is fixed at what its smallest buys pay.
func ConfigBaseFee(config dynamicbondingcurve.PoolConfigState) (BaseFee, error) {
	stored := config.PoolFees.BaseFee
	fee := BaseFee{Mode: BaseFeeMode(stored.BaseFeeMode), CliffFeeNumerator: stored.CliffFeeNumerator}
	switch fee.Mode {
	case BaseFeeModeFeeSchedulerLinear, BaseFeeModeFeeSchedulerExponential:
		fee.NumberOfPeriod = stored.FirstFactor
		fee.PeriodFrequency = stored.SecondFactor
		fee.ReductionFactor = stored.ThirdFactor
	case BaseFeeModeRateLimiter:
	default:
		return BaseFee{}, fmt.Errorf("unknown base fee mode %d", stored.BaseFeeMode)
	}
	return fee, nil
}

func (f BaseFee) parameters() dynamicbondingcurve.BaseFeeParameters {
	return dynamicbondingcurve.BaseFeeParameters{
		CliffFeeNumerator: f.CliffFeeNumerator,
		FirstFactor:       f.NumberOfPeriod,
		SecondFactor:      f.PeriodFrequency,
		ThirdFactor:       f.ReductionFactor,
		BaseFeeMode:       uint8(f.Mode),
	}
}

// Numerator returns the fee at currentPoint for a pool that was activated at
// activationPoint.
func (f BaseFee) Numerator(currentPoint, activationPoint uint64) (uint64, error) {
	if f.PeriodFrequency == 0 {
		return f.CliffFeeNumerator, nil
	}
	elapsed, err := subU64(currentPoint, activationPoint)
	if err != nil {
		return 0, fmt.Errorf("%w: point %d is before the activation at %d", ErrInvalidParameter, currentPoint, activationPoint)
	}
	return f.numeratorAt(uint16(min(elapsed/f.PeriodFrequency, uint64(f.NumberOfPeriod))))
}

// MinNumerator returns the fee at the end of the schedule.
func (f BaseFee) MinNumerator() (uint64, error) { return f.numeratorAt(f.NumberOfPeriod) }

func (f BaseFee) numeratorAt(period uint16) (uint64, error) {
	if period == 0 {
		return f.CliffFeeNumerator, nil
	}
	if f.Mode == BaseFeeModeFeeSchedulerLinear {
		reduction, err := mulDivU64(uint64(period), f.ReductionFactor, 1, roundDown)
		if err != nil {
			return 0, err
		}
		return subU64(f.CliffFeeNumerator, reduction)
	}
	if f.ReductionFactor > BasisPointMax {
		return 0, ErrMathOverflow
	}
	reduction := div(new(big.Int).Lsh(bigU64(f.ReductionFactor), 64), big.NewInt(BasisPointMax), roundDown)
	remaining := powQ64(reduction.Sub(oneQ64, reduction), uint64(period))
	return toU64(mulDiv(bigU64(f.CliffFeeNumerator), remaining, oneQ64, roundDown))
}

// rateLimiter is a base fee that rises with the size of a buy. The first
// reference amount pays the cliff fee, and each further one pays a step more
// than the one before it, up to the highest fee.
type rateLimiter struct{ cliff, step, reference *big.Int }

// configRateLimiter returns the rate limiter that applies to a buy at
// currentPoint, if there is one.
func configRateLimiter(config dynamicbondingcurve.PoolConfigState, currentPoint, activationPoint uint64) (rateLimiter, bool) {
	fee := config.PoolFees.BaseFee
	incrementBps, duration, reference := fee.FirstFactor, fee.SecondFactor, fee.ThirdFactor
	if BaseFeeMode(fee.BaseFeeMode) != BaseFeeModeRateLimiter || incrementBps == 0 || reference == 0 ||
		currentPoint > activationPoint+duration {
		return rateLimiter{}, false
	}
	return rateLimiter{
		cliff:     bigU64(fee.CliffFeeNumerator),
		step:      big.NewInt(int64(incrementBps) * (FeeDenominator / BasisPointMax)),
		reference: bigU64(reference),
	}, true
}

// numerator returns the fee of an amount that includes it.
func (l rateLimiter) numerator(amount *big.Int) *big.Int {
	if amount.Cmp(l.reference) <= 0 {
		return l.cliff
	}
	rest := new(big.Int).Sub(amount, l.reference)
	steps := new(big.Int).Quo(rest, l.reference)
	rate := big.NewInt(MaxFeeNumerator)
	if maxSteps := l.maxSteps(); steps.Cmp(maxSteps) < 0 {
		rate = l.rate(new(big.Int).Add(steps, bigOne))
	} else {
		steps = maxSteps
	}
	rest.Sub(rest, new(big.Int).Mul(steps, l.reference))

	// The whole reference amounts pay cliff*(steps+1) + step*steps*(steps+1)/2.
	count := new(big.Int).Add(steps, bigOne)
	stepped := new(big.Int).Mul(steps, count)
	stepped.Rsh(stepped.Mul(stepped, l.step), 1)
	total := count.Mul(count, l.cliff)
	total.Add(total, stepped).Mul(total, l.reference)
	total.Add(total, rest.Mul(rest, rate))

	fee := div(total, big.NewInt(FeeDenominator), roundUp)
	return mulDiv(fee, big.NewInt(FeeDenominator), amount, roundUp)
}

// numeratorOfRest returns the fee of an amount from what is left of it after
// the fee.
func (l rateLimiter) numeratorOfRest(rest *big.Int) (*big.Int, error) {
	if rest.Cmp(l.exclude(l.reference)) <= 0 {
		return l.cliff, nil
	}
	// The fee of an amount past maxAmount only rises by the highest fee.
	maxAmount := new(big.Int).Add(l.maxSteps(), bigOne)
	maxAmount.Mul(maxAmount, l.reference)
	overflows := maxAmount.Cmp(maxU64) > 0
	maxAmount = minBig(maxAmount, maxU64)
	maxRest := l.exclude(maxAmount)

	var amount *big.Int
	switch rest.Cmp(maxRest) {
	case 0:
		return l.numerator(maxAmount), nil
	case 1:
		if overflows {
			return nil, ErrMathOverflow
		}
		past := includeFeeBig(new(big.Int).Sub(rest, maxRest), big.NewInt(MaxFeeNumerator))
		amount = past.Add(past, maxAmount)
	default:
		amount = l.amountOfRest(rest)
	}
	fee := new(big.Int).Sub(amount, rest)
	numerator := mulDiv(fee, big.NewInt(FeeDenominator), amount, roundUp)
	if numerator.Cmp(l.cliff) < 0 {
		return nil, ErrMathOverflow
	}
	return numerator, nil
}

// amountOfRest solves the fee formula for the amount, which is a root of
//
//	step*amount^2 - reference*(2*FeeDenominator + step - 2*cliff)*amount + 2*rest*FeeDenominator*reference
//
// The whole part of the root pays its own fee, and what is missing to rest pays
// the fee of the next step.
func (l rateLimiter) amountOfRest(rest *big.Int) *big.Int {
	two := big.NewInt(2)
	linear := big.NewInt(2 * FeeDenominator)
	linear.Add(linear, l.step).Sub(linear, new(big.Int).Mul(two, l.cliff)).Mul(linear, l.reference)
	constant := new(big.Int).Mul(rest, big.NewInt(2*FeeDenominator))
	constant.Mul(constant, l.reference)

	discriminant := new(big.Int).Mul(linear, linear)
	discriminant.Sub(discriminant, constant.Mul(constant, new(big.Int).Mul(big.NewInt(4), l.step)))
	root := new(big.Int).Sub(linear, discriminant.Sqrt(discriminant))
	root.Quo(root, two.Mul(two, l.step))

	missing := new(big.Int).Sub(rest, l.exclude(root))
	return root.Add(root, includeFeeBig(missing, l.rate(new(big.Int).Quo(root, l.reference))))
}

func (l rateLimiter) maxSteps() *big.Int {
	steps := new(big.Int).Sub(big.NewInt(MaxFeeNumerator), l.cliff)
	return steps.Quo(steps, l.step)
}

// rate returns the fee that a reference amount pays after steps others.
func (l rateLimiter) rate(steps *big.Int) *big.Int {
	rate := new(big.Int).Mul(steps, l.step)
	return rate.Add(rate, l.cliff)
}

func (l rateLimiter) exclude(amount *big.Int) *big.Int {
	fee := mulDiv(amount, l.numerator(amount), big.NewInt(FeeDenominator), roundUp)
	return new(big.Int).Sub(amount, fee)
}

func includeFeeBig(rest, numerator *big.Int) *big.Int {
	return mulDiv(rest, big.NewInt(FeeDenominator), new(big.Int).Sub(big.NewInt(FeeDenominator), numerator), roundUp)
}
