package dbc_test

import (
	"errors"
	"math"
	"math/big"
	"reflect"
	"testing"

	bin "github.com/gagliardetto/binary"
	"github.com/gagliardetto/solana-go"

	"github.com/MeteoraAg/dynamic-bonding-curve-sdk/go/dbc"
	"github.com/MeteoraAg/dynamic-bonding-curve-sdk/go/dynamicbondingcurve"
)

const (
	day = 86_400
	// tokenUnit is a whole base token.
	tokenUnit = 1_000_000
)

// curveVector is a config of the TypeScript SDK, from testdata/vectors.ts.
type curveVector struct {
	Settings, Builder string
	Config            dynamicbondingcurve.ConfigParameters
}

// curveSettings returns the settings that testdata/vectors.ts builds its curves
// with.
func curveSettings(t *testing.T) map[string]dbc.CurveSettings {
	t.Helper()
	baseFee, err := dbc.FeeSchedulerBaseFee(dbc.FeeSchedulerParams{
		Mode:           dbc.BaseFeeModeFeeSchedulerExponential,
		StartingFeeBps: 5_000,
		EndingFeeBps:   120,
		NumberOfPeriod: 60,
		TotalDuration:  3_600,
	})
	if err != nil {
		t.Fatal(err)
	}
	dynamicFee, err := dbc.NewDynamicFee(120, 0)
	if err != nil {
		t.Fatal(err)
	}
	liquidityVesting, err := dbc.NewLiquidityVesting(dbc.LiquidityVestingSchedule{
		Percentage: 30, BpsPerPeriod: 100, NumberOfPeriods: 90, CliffDuration: day, TotalDuration: 90 * day,
	})
	if err != nil {
		t.Fatal(err)
	}
	lockedVesting, err := dbc.NewLockedVesting(dbc.LockedVestingSchedule{
		TotalAmount:       100_000_000 * tokenUnit,
		CliffUnlockAmount: 10_000_000 * tokenUnit,
		CliffDuration:     3_600,
		NumberOfPeriod:    7,
		TotalDuration:     7 * day,
	})
	if err != nil {
		t.Fatal(err)
	}
	plain := dbc.CurveSettings{
		ActivationType: dbc.ActivationTypeTimestamp,
		Token: dbc.TokenSettings{
			Decimals:    6,
			TotalSupply: 1_000_000_000 * tokenUnit,
			Authority:   dbc.TokenAuthorityImmutable,
		},
		Fees: dbc.FeeSettings{
			BaseFee:             baseFee,
			DynamicFee:          dynamicFee,
			CreatorPercentage:   30,
			PoolCreationFee:     solana.LAMPORTS_PER_SOL / 100,
			FirstSwapWithMinFee: true,
		},
		Migration: dbc.MigrationSettings{FeeOption: dbc.MigrationFeeOptionFixedBps100},
		Partner:   dbc.LiquidityShare{PermanentLockedPercentage: 50},
		Creator:   dbc.LiquidityShare{UnlockedPercentage: 20, Vesting: liquidityVesting},
	}

	reserved := plain
	reserved.Token.Leftover = 50_000_000 * tokenUnit
	reserved.Token.LockedVesting = lockedVesting
	reserved.Migration.FeePercentage, reserved.Migration.CreatorFeePercentage = 15, 40

	compounding := plain
	compounding.Migration = dbc.MigrationSettings{
		FeeOption: dbc.MigrationFeeOptionCustomizable,
		PoolFee: dbc.MigratedPoolFee{
			FeeBps:            400,
			CollectFeeMode:    dbc.MigratedCollectFeeModeCompounding,
			CompoundingFeeBps: 5_000,
			HasDynamicFee:     true,
			Scheduler: &dbc.MarketCapScheduler{
				Mode:               dbc.MigratedBaseFeeModeMarketCapSchedulerExponential,
				EndingFeeBps:       50,
				NumberOfPeriod:     20,
				PriceMultiple:      30,
				ExpirationDuration: 30 * day,
			},
		},
	}
	return map[string]dbc.CurveSettings{
		"plain":                               plain,
		"vesting, leftover and migration fee": reserved,
		"compounding":                         compounding,
	}
}

// curveBuilders returns the builders with the arguments of testdata/vectors.ts.
func curveBuilders(t *testing.T) map[string]func(dbc.CurveSettings) (dynamicbondingcurve.ConfigParameters, error) {
	t.Helper()
	const initialMarketCap, migrationMarketCap = 30 * solana.LAMPORTS_PER_SOL, 420 * solana.LAMPORTS_PER_SOL
	sqrtPrice := func(price string) *big.Int {
		value, ok := new(big.Rat).SetString(price)
		if !ok {
			t.Fatalf("invalid price %s", price)
		}
		sqrtPrice, err := dbc.SqrtPriceFromPrice(value, 6, 9)
		if err != nil {
			t.Fatal(err)
		}
		return sqrtPrice
	}
	return map[string]func(dbc.CurveSettings) (dynamicbondingcurve.ConfigParameters, error){
		"percentage": func(s dbc.CurveSettings) (dynamicbondingcurve.ConfigParameters, error) {
			return dbc.BuildCurve(s, 17.5, 85*solana.LAMPORTS_PER_SOL)
		},
		"marketCap": func(s dbc.CurveSettings) (dynamicbondingcurve.ConfigParameters, error) {
			return dbc.BuildCurveWithMarketCap(s, initialMarketCap, migrationMarketCap)
		},
		"twoSegments": func(s dbc.CurveSettings) (dynamicbondingcurve.ConfigParameters, error) {
			return dbc.BuildCurveWithTwoSegments(s, initialMarketCap, migrationMarketCap, 20)
		},
		"midPrice": func(s dbc.CurveSettings) (dynamicbondingcurve.ConfigParameters, error) {
			return dbc.BuildCurveWithMidPrice(s, initialMarketCap, migrationMarketCap, 20, sqrtPrice("0.0000001"))
		},
		"liquidityWeights": func(s dbc.CurveSettings) (dynamicbondingcurve.ConfigParameters, error) {
			var weights [dbc.MaxCurvePoints]float64
			for i := range weights {
				weights[i] = math.Pow(1.2, float64(i))
			}
			return dbc.BuildCurveWithLiquidityWeights(s, initialMarketCap, migrationMarketCap, weights)
		},
		"customSqrtPrices": func(s dbc.CurveSettings) (dynamicbondingcurve.ConfigParameters, error) {
			return dbc.BuildCurveWithCustomSqrtPrices(s, []*big.Int{
				sqrtPrice("0.00000003"), sqrtPrice("0.00000005"), sqrtPrice("0.0000002"), sqrtPrice("0.0000009"),
			}, []float64{2, 1, 1.5})
		},
	}
}

func TestBuildCurveMatchesTypeScript(t *testing.T) {
	settings, builders := curveSettings(t), curveBuilders(t)
	for _, vector := range readVectors[[]curveVector](t, "curves.json") {
		t.Run(vector.Builder+", "+vector.Settings, func(t *testing.T) {
			got, err := builders[vector.Builder](settings[vector.Settings])
			if err != nil {
				t.Fatal(err)
			}
			want := vector.Config
			wantClose(t, "migration quote threshold", new(big.Int).SetUint64(got.MigrationQuoteThreshold), new(big.Int).SetUint64(want.MigrationQuoteThreshold))
			wantClose(t, "start price", got.SqrtStartPrice.BigInt(), want.SqrtStartPrice.BigInt())
			if len(got.Curve) != len(want.Curve) {
				t.Fatalf("the curve has %d points, want %d", len(got.Curve), len(want.Curve))
			}
			for i, point := range got.Curve {
				wantClose(t, "price", point.SqrtPrice.BigInt(), want.Curve[i].SqrtPrice.BigInt())
				wantClose(t, "liquidity", point.Liquidity.BigInt(), want.Curve[i].Liquidity.BigInt())
			}

			for _, params := range []*dynamicbondingcurve.ConfigParameters{&got, &want} {
				params.MigrationQuoteThreshold, params.SqrtStartPrice, params.Curve = 0, bin.Uint128{}, nil
				params.PoolFees.DynamicFee.BinStepU128.Endianness = nil
			}
			if !reflect.DeepEqual(got, want) {
				t.Errorf("parameters\n%+v, want\n%+v", got, want)
			}
		})
	}
}

// wantClose allows for the TypeScript SDK's decimals, which hold 20 digits.
func wantClose(t *testing.T, name string, got, want *big.Int) {
	t.Helper()
	difference := new(big.Int).Sub(got, want)
	tolerance := new(big.Int).Quo(want, big.NewInt(1_000_000_000))
	if difference.Abs(difference).Cmp(tolerance) > 0 {
		t.Errorf("%s is %s, want %s", name, got, want)
	}
}

// A built curve migrates at its last price and uses the supply. At these prices
// a lamport is worth some 2,000 units of the base token, which the rounding of
// the quote tokens leaves over.
func TestBuildCurveUsesSupply(t *testing.T) {
	settings := curveSettings(t)
	for settingsName, settings := range settings {
		for builderName, build := range curveBuilders(t) {
			t.Run(builderName+", "+settingsName, func(t *testing.T) {
				params, err := build(settings)
				if err != nil {
					t.Fatal(err)
				}
				config, err := dbc.PreviewConfig(dbc.CreateConfigParams{
					LeftoverReceiver: dbc.PoolAuthority, QuoteMint: solana.WrappedSol, Parameters: params,
				}, dbc.TokenTypeSPL)
				if err != nil {
					t.Fatal(err)
				}
				wantClose(t, "migration price", config.Data.MigrationSqrtPrice.BigInt(), params.Curve[len(params.Curve)-1].SqrtPrice.BigInt())
				split, err := dbc.ConfigSupplySplit(config.Data)
				if err != nil {
					t.Fatal(err)
				}
				if leftover := settings.Token.Leftover; split.Leftover < leftover || split.Leftover > leftover+50_000 {
					t.Errorf("%d base tokens are left over, want %d", split.Leftover, leftover)
				}
			})
		}
	}
}

func TestPercentageSupplyOnMigration(t *testing.T) {
	settings := curveSettings(t)["plain"]
	// A price that rises fourfold sells twice what it migrates.
	got, err := dbc.PercentageSupplyOnMigration(settings, 100*solana.LAMPORTS_PER_SOL, 400*solana.LAMPORTS_PER_SOL)
	if err != nil {
		t.Fatal(err)
	}
	if want := 100.0 / 3; math.Abs(got-want) > 1e-9 {
		t.Errorf("percentage is %v, want %v", got, want)
	}
}

func TestBuildCurveRejects(t *testing.T) {
	settings := curveSettings(t)
	plain, compounding := settings["plain"], settings["compounding"]
	noSupply := plain
	noSupply.Token.Leftover = plain.Token.TotalSupply
	allFee := plain
	allFee.Migration.FeePercentage = 100
	price := dbc.MinSqrtPrice()
	for name, build := range map[string]func() (dynamicbondingcurve.ConfigParameters, error){
		"no supply for the curve": func() (dynamicbondingcurve.ConfigParameters, error) {
			return dbc.BuildCurve(noSupply, 20, 1_000_000_000)
		},
		"no threshold": func() (dynamicbondingcurve.ConfigParameters, error) {
			return dbc.BuildCurve(compounding, 20, 0)
		},
		"market cap that rounds to no threshold": func() (dynamicbondingcurve.ConfigParameters, error) {
			return dbc.BuildCurveWithMarketCap(compounding, 1, 2)
		},
		"migration fee of 100%": func() (dynamicbondingcurve.ConfigParameters, error) {
			return dbc.BuildCurve(allFee, 20, 1_000_000_000)
		},
		"whole supply on migration": func() (dynamicbondingcurve.ConfigParameters, error) {
			return dbc.BuildCurve(plain, 100, 1_000_000_000)
		},
		"more on migration than sold": func() (dynamicbondingcurve.ConfigParameters, error) {
			return dbc.BuildCurve(plain, 60, 1_000_000_000)
		},
		"market cap that falls": func() (dynamicbondingcurve.ConfigParameters, error) {
			return dbc.BuildCurveWithMarketCap(plain, 2_000_000_000, 1_000_000_000)
		},
		"no market cap": func() (dynamicbondingcurve.ConfigParameters, error) {
			return dbc.BuildCurveWithTwoSegments(plain, 0, 1_000_000_000, 20)
		},
		"mid price over the migration price": func() (dynamicbondingcurve.ConfigParameters, error) {
			return dbc.BuildCurveWithMidPrice(plain, 1_000_000_000, 2_000_000_000, 20, dbc.MaxSqrtPrice())
		},
		"no mid price": func() (dynamicbondingcurve.ConfigParameters, error) {
			return dbc.BuildCurveWithMidPrice(plain, 1_000_000_000, 2_000_000_000, 20, nil)
		},
		"one price": func() (dynamicbondingcurve.ConfigParameters, error) {
			return dbc.BuildCurveWithCustomSqrtPrices(plain, []*big.Int{price}, nil)
		},
		"prices that do not rise": func() (dynamicbondingcurve.ConfigParameters, error) {
			return dbc.BuildCurveWithCustomSqrtPrices(plain, []*big.Int{price, price}, nil)
		},
		"weights that do not match": func() (dynamicbondingcurve.ConfigParameters, error) {
			return dbc.BuildCurveWithCustomSqrtPrices(plain, []*big.Int{price, new(big.Int).Lsh(price, 1)}, []float64{1, 2})
		},
		"weight of 0": func() (dynamicbondingcurve.ConfigParameters, error) {
			return dbc.BuildCurveWithLiquidityWeights(plain, 1_000_000_000, 2_000_000_000, [dbc.MaxCurvePoints]float64{})
		},
	} {
		if _, err := build(); !errors.Is(err, dbc.ErrInvalidParameter) {
			t.Errorf("%s: error %v, want ErrInvalidParameter", name, err)
		}
	}
}
