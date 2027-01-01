package dbc

import (
	"fmt"
	"math"
	"math/big"

	"github.com/MeteoraAg/dynamic-bonding-curve-sdk/go/dynamicbondingcurve"
)

const (
	secondsPerDay = 24 * 60 * 60
	// maxLockDuration is how long migrated liquidity can take to vest.
	maxLockDuration = 2 * 365 * secondsPerDay
	// minLockedBps is how much of the migrated liquidity has to be locked a day
	// after the migration.
	minLockedBps = 1_000
)

// LockedVestingSchedule describes base tokens that unlock for the creator after
// the migration. Amounts are in the smallest unit, and durations in seconds.
type LockedVestingSchedule struct {
	TotalAmount uint64
	// CliffUnlockAmount is the part that unlocks at once after CliffDuration.
	CliffUnlockAmount uint64
	// CliffDuration starts with the migration.
	CliffDuration uint64
	// NumberOfPeriod and TotalDuration are how the rest unlocks after the cliff.
	// They are 0 when there is no rest.
	NumberOfPeriod, TotalDuration uint64
}

// NewLockedVesting returns the vesting parameters of a schedule. What does not
// divide into the periods unlocks at the cliff.
func NewLockedVesting(schedule LockedVestingSchedule) (dynamicbondingcurve.LockedVestingParams, error) {
	none := dynamicbondingcurve.LockedVestingParams{}
	rest, err := subU64(schedule.TotalAmount, schedule.CliffUnlockAmount)
	if err != nil {
		return none, fmt.Errorf("%w: the cliff unlocks more than the total", ErrInvalidParameter)
	}
	vesting := dynamicbondingcurve.LockedVestingParams{
		CliffDurationFromMigrationTime: schedule.CliffDuration,
		// A vesting needs a frequency, also without periods.
		Frequency:         1,
		CliffUnlockAmount: schedule.TotalAmount,
	}
	if rest > 0 {
		if schedule.NumberOfPeriod == 0 {
			return none, fmt.Errorf("%w: the vesting after the cliff has no periods", ErrInvalidParameter)
		}
		vesting.NumberOfPeriod = schedule.NumberOfPeriod
		vesting.Frequency = schedule.TotalDuration / schedule.NumberOfPeriod
		vesting.AmountPerPeriod = rest / schedule.NumberOfPeriod
		vesting.CliffUnlockAmount -= vesting.AmountPerPeriod * schedule.NumberOfPeriod
	}
	return vesting, validateLockedVesting(vesting)
}

// LockedVestingTotal returns the base tokens that a locked vesting releases in
// all.
func LockedVestingTotal(vesting dynamicbondingcurve.LockedVestingParams) (uint64, error) {
	total, err := mulDivU64(vesting.AmountPerPeriod, vesting.NumberOfPeriod, 1, roundDown)
	if err != nil {
		return 0, err
	}
	return addU64(total, vesting.CliffUnlockAmount)
}

func validateLockedVesting(vesting dynamicbondingcurve.LockedVestingParams) error {
	if vesting == (dynamicbondingcurve.LockedVestingParams{}) {
		return nil
	}
	total, err := LockedVestingTotal(vesting)
	if err != nil {
		return fmt.Errorf("locked vesting: %w", err)
	}
	if total == 0 || vesting.Frequency == 0 {
		return fmt.Errorf("%w: a locked vesting needs an amount and a frequency", ErrInvalidParameter)
	}
	return nil
}

// LiquidityVestingSchedule describes migrated liquidity that unlocks over time.
// Durations are in seconds.
type LiquidityVestingSchedule struct {
	// Percentage is the share of the migrated liquidity that vests.
	Percentage uint8
	// BpsPerPeriod is the share of it that unlocks each period. The rest unlocks
	// at the cliff, which is everything when there are no periods.
	BpsPerPeriod    uint16
	NumberOfPeriods uint16
	// CliffDuration starts with the migration, and TotalDuration with the end of
	// the cliff. Together they take two years at most.
	CliffDuration, TotalDuration uint32
}

// NewLiquidityVesting returns the vesting parameters of a schedule.
func NewLiquidityVesting(schedule LiquidityVestingSchedule) (dynamicbondingcurve.LiquidityVestingInfoParams, error) {
	vesting := dynamicbondingcurve.LiquidityVestingInfoParams{
		VestingPercentage:              schedule.Percentage,
		BpsPerPeriod:                   schedule.BpsPerPeriod,
		NumberOfPeriods:                schedule.NumberOfPeriods,
		CliffDurationFromMigrationTime: schedule.CliffDuration,
	}
	if schedule.NumberOfPeriods > 0 {
		vesting.Frequency = schedule.TotalDuration / uint32(schedule.NumberOfPeriods)
	}
	return vesting, validateLiquidityVesting(vesting)
}

// liquiditySchedule is how vested liquidity unlocks after the migration, as the
// program passes it to DAMM v2 for a position of maxU128 liquidity.
type liquiditySchedule struct {
	total, perPeriod *big.Int
	periods          uint64
	// cliff and frequency are in seconds.
	cliff, frequency uint64
}

func newLiquiditySchedule(vesting dynamicbondingcurve.LiquidityVestingInfoParams) liquiditySchedule {
	schedule := liquiditySchedule{
		total:     mulDiv(maxU128, big.NewInt(int64(vesting.VestingPercentage)), big.NewInt(100), roundDown),
		perPeriod: new(big.Int),
		periods:   uint64(vesting.NumberOfPeriods),
		cliff:     uint64(vesting.CliffDurationFromMigrationTime),
		frequency: uint64(vesting.Frequency),
	}
	if schedule.periods > 0 {
		afterCliff := mulDiv(schedule.total, bigU64(uint64(vesting.BpsPerPeriod)*schedule.periods), big.NewInt(BasisPointMax), roundDown)
		schedule.perPeriod.Quo(afterCliff, bigU64(schedule.periods))
	}
	if schedule.perPeriod.Sign() == 0 {
		schedule.periods, schedule.frequency = 0, 0
		schedule.cliff = max(schedule.cliff, 1)
	}
	return schedule
}

// lockedBps returns the share of the migrated liquidity that is still locked
// some seconds after the migration.
func (s liquiditySchedule) lockedBps(seconds uint64) uint64 {
	locked := new(big.Int).Set(s.total)
	if seconds >= s.cliff {
		left := s.periods
		if s.frequency > 0 {
			left -= min((seconds-s.cliff)/s.frequency, s.periods)
		}
		locked.Mul(s.perPeriod, bigU64(left))
	}
	return mulDiv(locked, big.NewInt(BasisPointMax), maxU128, roundDown).Uint64()
}

func validateLiquidityVesting(vesting dynamicbondingcurve.LiquidityVestingInfoParams) error {
	if vesting == (dynamicbondingcurve.LiquidityVestingInfoParams{}) {
		return nil
	}
	if vesting.VestingPercentage == 0 || vesting.VestingPercentage > 100 {
		return fmt.Errorf("%w: a vesting of %d%% of the liquidity", ErrInvalidParameter, vesting.VestingPercentage)
	}
	totalBps := uint64(vesting.BpsPerPeriod) * uint64(vesting.NumberOfPeriods)
	if totalBps > BasisPointMax {
		return fmt.Errorf("%w: the liquidity vesting releases %d bps, over 100%%", ErrInvalidParameter, totalBps)
	}
	schedule := newLiquiditySchedule(vesting)
	if schedule.periods > 0 && schedule.frequency == 0 {
		return fmt.Errorf("%w: a liquidity vesting with periods needs a frequency", ErrInvalidParameter)
	}
	if duration := schedule.cliff + schedule.frequency*schedule.periods; duration > maxLockDuration {
		return fmt.Errorf("%w: the liquidity vesting takes %d seconds, over %d", ErrInvalidParameter, duration, maxLockDuration)
	}
	return nil
}

// LockedLiquidityBps returns the share of a config's migrated liquidity that is
// locked some seconds after the migration, for good or by its vesting. It has to
// be 1000 or more after a day.
func LockedLiquidityBps(params dynamicbondingcurve.ConfigParameters, seconds uint64) uint16 {
	locked := (uint64(params.PartnerPermanentLockedLiquidityPercentage) + uint64(params.CreatorPermanentLockedLiquidityPercentage)) * 100
	locked += newLiquiditySchedule(params.PartnerLiquidityVestingInfo).lockedBps(seconds)
	locked += newLiquiditySchedule(params.CreatorLiquidityVestingInfo).lockedBps(seconds)
	return uint16(min(locked, math.MaxUint16))
}
