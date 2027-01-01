package dbc_test

import (
	"errors"
	"math"
	"testing"

	"github.com/MeteoraAg/dynamic-bonding-curve-sdk/go/dbc"
)

func TestFeeConversions(t *testing.T) {
	for _, test := range []struct {
		bps  float64
		want uint64
	}{{0, 0}, {0.5, 50_000}, {1, 100_000}, {12.345678, 1_234_567}, {25, 2_500_000}, {9_900, 990_000_000}} {
		if got := dbc.FeeBpsToNumerator(test.bps); got != test.want {
			t.Errorf("FeeBpsToNumerator(%g) = %d, want %d", test.bps, got, test.want)
		}
	}
	for _, test := range []struct {
		numerator uint64
		want      uint16
	}{{0, 0}, {99_999, 0}, {100_000, 1}, {2_500_000, 25}, {990_000_000, 9_900}} {
		if got := dbc.FeeNumeratorToBps(test.numerator); got != test.want {
			t.Errorf("FeeNumeratorToBps(%d) = %d, want %d", test.numerator, got, test.want)
		}
	}
}

func TestFixedBaseFee(t *testing.T) {
	got, err := dbc.FixedBaseFee(100)
	if err != nil {
		t.Fatal(err)
	}
	if want := (dbc.BaseFee{CliffFeeNumerator: 10_000_000}); got != want {
		t.Errorf("fee = %+v, want %+v", got, want)
	}
	for _, bps := range []float64{-1, 0, 24.9, 9_901, 1e30, math.NaN(), math.Inf(1)} {
		if _, err := dbc.FixedBaseFee(bps); !errors.Is(err, dbc.ErrInvalidParameter) {
			t.Errorf("FixedBaseFee(%g): error = %v", bps, err)
		}
	}
}

func TestFeeSchedulerBaseFee(t *testing.T) {
	const linear, exponential = dbc.BaseFeeModeFeeSchedulerLinear, dbc.BaseFeeModeFeeSchedulerExponential
	tests := []struct {
		name   string
		params dbc.FeeSchedulerParams
		want   dbc.BaseFee
		lowest uint64
	}{
		{"linear", dbc.FeeSchedulerParams{Mode: linear, StartingFeeBps: 5_000, EndingFeeBps: 100, NumberOfPeriod: 120, TotalDuration: 7_200},
			dbc.BaseFee{Mode: linear, CliffFeeNumerator: 500_000_000, NumberOfPeriod: 120, PeriodFrequency: 60, ReductionFactor: 4_083_333}, 10_000_040},
		// The cube root of 1/8 is a round number, where the last place counts.
		{"exponential, round root", dbc.FeeSchedulerParams{Mode: exponential, StartingFeeBps: 800, EndingFeeBps: 100, NumberOfPeriod: 3, TotalDuration: 1_000},
			dbc.BaseFee{Mode: exponential, CliffFeeNumerator: 80_000_000, NumberOfPeriod: 3, PeriodFrequency: 333, ReductionFactor: 5_000}, 10_000_000},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			got, err := dbc.FeeSchedulerBaseFee(test.params)
			if err != nil {
				t.Fatal(err)
			}
			if got != test.want {
				t.Errorf("fee = %+v, want %+v", got, test.want)
			}
			const activation = 500
			end := activation + test.params.TotalDuration
			for point, want := range map[uint64]uint64{activation: test.want.CliffFeeNumerator, end: test.lowest, 10 * end: test.lowest} {
				if fee, err := got.Numerator(point, activation); err != nil || fee != want {
					t.Errorf("fee at %d = %d, %v, want %d", point, fee, err, want)
				}
			}
		})
	}
}

func TestFeeSchedulerBaseFeeRefused(t *testing.T) {
	valid := dbc.FeeSchedulerParams{StartingFeeBps: 5_000, EndingFeeBps: 100, NumberOfPeriod: 10, TotalDuration: 600}
	for name, change := range map[string]func(*dbc.FeeSchedulerParams){
		"rate limiter":                      func(p *dbc.FeeSchedulerParams) { p.Mode = dbc.BaseFeeModeRateLimiter },
		"no periods":                        func(p *dbc.FeeSchedulerParams) { p.NumberOfPeriod = 0 },
		"duration below a point per period": func(p *dbc.FeeSchedulerParams) { p.TotalDuration = 9 },
		"ending equal to starting":          func(p *dbc.FeeSchedulerParams) { p.EndingFeeBps = 5_000 },
		"starting over the highest":         func(p *dbc.FeeSchedulerParams) { p.StartingFeeBps = 9_901 },
		"ending below the lowest":           func(p *dbc.FeeSchedulerParams) { p.EndingFeeBps = 24 },
		"not a number":                      func(p *dbc.FeeSchedulerParams) { p.StartingFeeBps = math.NaN() },
		"difference that is too small":      func(p *dbc.FeeSchedulerParams) { p.EndingFeeBps = 4_999.99999 },
		"exponential, ending 0 in one period": func(p *dbc.FeeSchedulerParams) {
			p.Mode, p.EndingFeeBps, p.NumberOfPeriod = dbc.BaseFeeModeFeeSchedulerExponential, 0, 1
		},
	} {
		params := valid
		change(&params)
		if _, err := dbc.FeeSchedulerBaseFee(params); !errors.Is(err, dbc.ErrInvalidParameter) {
			t.Errorf("%s: error = %v", name, err)
		}
	}
}

func TestNewDynamicFee(t *testing.T) {
	standard, err := dbc.NewDynamicFee(100, 0)
	if err != nil {
		t.Fatal(err)
	}
	highest, err := dbc.NewDynamicFee(100, 1_500)
	if err != nil {
		t.Fatal(err)
	}
	if *standard != *highest {
		t.Errorf("the default fee is %+v, want %+v", standard, highest)
	}
	// The fee that the highest volatility adds, in the program's formula.
	volatility := float64(highest.MaxVolatilityAccumulator) * float64(highest.BinStep)
	added := volatility * volatility * float64(highest.VariableFeeControl) / 1e11
	if limit := 0.2 * 10_000_000; added > limit || added < 0.99*limit {
		t.Errorf("the dynamic fee adds up to %.0f, want %.0f", added, limit)
	}
	for _, test := range []struct {
		bps    float64
		change uint16
	}{{100, 1_501}, {24, 0}, {-1, 0}, {math.NaN(), 0}, {100, 1}} {
		if _, err := dbc.NewDynamicFee(test.bps, test.change); !errors.Is(err, dbc.ErrInvalidParameter) {
			t.Errorf("NewDynamicFee(%g, %d): error = %v", test.bps, test.change, err)
		}
	}
}
