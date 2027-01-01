package dbc_test

import (
	"errors"
	"math"
	"testing"

	"github.com/MeteoraAg/dynamic-bonding-curve-sdk/go/dbc"
	"github.com/MeteoraAg/dynamic-bonding-curve-sdk/go/dynamicbondingcurve"
)

func TestNewLockedVesting(t *testing.T) {
	tests := []struct {
		name     string
		schedule dbc.LockedVestingSchedule
		want     dynamicbondingcurve.LockedVestingParams
	}{
		{
			"periods",
			dbc.LockedVestingSchedule{TotalAmount: 1_000, CliffUnlockAmount: 100, CliffDuration: day, NumberOfPeriod: 9, TotalDuration: 9 * day},
			dynamicbondingcurve.LockedVestingParams{AmountPerPeriod: 100, CliffDurationFromMigrationTime: day, Frequency: day, NumberOfPeriod: 9, CliffUnlockAmount: 100},
		},
		{
			"amount that does not divide",
			dbc.LockedVestingSchedule{TotalAmount: 1_000, NumberOfPeriod: 7, TotalDuration: 7 * day},
			dynamicbondingcurve.LockedVestingParams{AmountPerPeriod: 142, Frequency: day, NumberOfPeriod: 7, CliffUnlockAmount: 6},
		},
		{
			"cliff only",
			dbc.LockedVestingSchedule{TotalAmount: 1_000, CliffUnlockAmount: 1_000, CliffDuration: day},
			dynamicbondingcurve.LockedVestingParams{CliffDurationFromMigrationTime: day, Frequency: 1, CliffUnlockAmount: 1_000},
		},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			got, err := dbc.NewLockedVesting(test.schedule)
			if err != nil {
				t.Fatal(err)
			}
			if got != test.want {
				t.Errorf("vesting = %+v, want %+v", got, test.want)
			}
			if total, err := dbc.LockedVestingTotal(got); err != nil || total != test.schedule.TotalAmount {
				t.Errorf("the vesting releases %d, %v, want %d", total, err, test.schedule.TotalAmount)
			}
		})
	}
	for name, schedule := range map[string]dbc.LockedVestingSchedule{
		"nothing":                       {},
		"cliff over the total":          {TotalAmount: 1, CliffUnlockAmount: 2},
		"no periods after the cliff":    {TotalAmount: 2, CliffUnlockAmount: 1},
		"periods shorter than a second": {TotalAmount: 100, NumberOfPeriod: 10, TotalDuration: 9},
	} {
		if _, err := dbc.NewLockedVesting(schedule); !errors.Is(err, dbc.ErrInvalidParameter) {
			t.Errorf("%s: error = %v", name, err)
		}
	}
	tooMuch := dynamicbondingcurve.LockedVestingParams{AmountPerPeriod: math.MaxUint64, NumberOfPeriod: 2}
	if _, err := dbc.LockedVestingTotal(tooMuch); !errors.Is(err, dbc.ErrMathOverflow) {
		t.Errorf("total over a u64: error = %v", err)
	}
}

func TestNewLiquidityVestingRefused(t *testing.T) {
	for name, schedule := range map[string]dbc.LiquidityVestingSchedule{
		"no share":                  {BpsPerPeriod: 100, NumberOfPeriods: 10, TotalDuration: day},
		"share over 100%":           {Percentage: 101, CliffDuration: day},
		"periods over 100%":         {Percentage: 50, BpsPerPeriod: 1_001, NumberOfPeriods: 10, TotalDuration: day},
		"periods without duration":  {Percentage: 50, BpsPerPeriod: 100, NumberOfPeriods: 10},
		"longer than two years":     {Percentage: 50, CliffDuration: 2*365*day + 1},
		"two years after the cliff": {Percentage: 50, BpsPerPeriod: 100, NumberOfPeriods: 10, CliffDuration: day, TotalDuration: 2 * 365 * day},
	} {
		if _, err := dbc.NewLiquidityVesting(schedule); !errors.Is(err, dbc.ErrInvalidParameter) {
			t.Errorf("%s: error = %v", name, err)
		}
	}
}

func TestLockedLiquidityBps(t *testing.T) {
	// 40% of the liquidity: half of it at the cliff, and a tenth each day after.
	vesting, err := dbc.NewLiquidityVesting(dbc.LiquidityVestingSchedule{
		Percentage: 40, BpsPerPeriod: 1_000, NumberOfPeriods: 5, CliffDuration: 2 * day, TotalDuration: 5 * day,
	})
	if err != nil {
		t.Fatal(err)
	}
	params := dynamicbondingcurve.ConfigParameters{
		PartnerPermanentLockedLiquidityPercentage: 5,
		PartnerLiquidityPercentage:                55,
		CreatorLiquidityVestingInfo:               vesting,
	}
	for _, test := range []struct {
		days float64
		want uint16
	}{{0, 4_500}, {1.99, 4_500}, {2, 2_500}, {2.5, 2_500}, {3, 2_100}, {6, 900}, {7, 500}, {700, 500}} {
		// The program rounds the vested liquidity down, by a bps at most.
		if got := dbc.LockedLiquidityBps(params, uint64(test.days*day)); got != test.want && got != test.want-1 {
			t.Errorf("%d bps are locked after %g days, want %d", got, test.days, test.want)
		}
	}
}
