//go:build integration

package dbc_test

import (
	"testing"

	token2022 "github.com/gagliardetto/solana-go/programs/token-2022"

	"github.com/MeteoraAg/dynamic-bonding-curve-sdk/go/dbc"
	"github.com/MeteoraAg/dynamic-bonding-curve-sdk/go/dynamicbondingcurve"
)

// createConfig checks that the program stores the config that CreateConfig
// returns.
func TestCreateConfig(t *testing.T) {
	t.Parallel()
	partner := newWallet(t)
	quoteWithFee := createMint(t, partner, badgedMints[0], &token2022.TransferFee{TransferFeeBasisPoints: 200, MaximumFee: 1_000_000})
	for name, change := range map[string]func(*dbc.CreateConfigParams){
		"defaults": nil,
		"fee scheduler and dynamic fee": func(p *dbc.CreateConfigParams) {
			p.Parameters.PoolFees = dynamicbondingcurve.PoolFeeParameters{
				BaseFee: dynamicbondingcurve.BaseFeeParameters{
					CliffFeeNumerator: 500_000_000,
					FirstFactor:       60,
					SecondFactor:      30,
					ThirdFactor:       500,
					BaseFeeMode:       uint8(dbc.BaseFeeModeFeeSchedulerExponential),
				},
				DynamicFee: dynamicFee(),
			}
			p.Parameters.CollectFeeMode = uint8(dbc.CollectFeeModeOutputToken)
			p.Parameters.EnableFirstSwapWithMinFee = true
		},
		"vesting and migration fees": func(p *dbc.CreateConfigParams) {
			p.Parameters.LockedVesting = dynamicbondingcurve.LockedVestingParams{
				AmountPerPeriod:   1_000_000_000,
				Frequency:         60,
				NumberOfPeriod:    100,
				CliffUnlockAmount: 5_000_000_000,
			}
			p.Parameters.MigrationFee = dynamicbondingcurve.MigrationFee{FeePercentage: 15, CreatorFeePercentage: 30}
			p.Parameters.PoolCreationFee = 10_000_000
			p.Parameters.PartnerPermanentLockedLiquidityPercentage = 0
			p.Parameters.PartnerLiquidityVestingInfo = dynamicbondingcurve.LiquidityVestingInfoParams{
				VestingPercentage:              30,
				BpsPerPeriod:                   100,
				NumberOfPeriods:                50,
				CliffDurationFromMigrationTime: 86_400,
				Frequency:                      3_600,
			}
		},
		"market cap scheduler": func(p *dbc.CreateConfigParams) {
			p.Parameters.MigrationFeeOption = uint8(dbc.MigrationFeeOptionCustomizable)
			p.Parameters.MigratedPoolFee = dynamicbondingcurve.MigratedPoolFee{DynamicFee: 1, PoolFeeBps: 500}
			p.Parameters.MigratedPoolBaseFeeMode = uint8(dbc.MigratedBaseFeeModeMarketCapSchedulerLinear)
			p.Parameters.MigratedPoolMarketCapFeeSchedulerParams = dynamicbondingcurve.MigratedPoolMarketCapFeeSchedulerParams{
				NumberOfPeriod:              10,
				SqrtPriceStepBps:            500,
				SchedulerExpirationDuration: 86_400,
				ReductionFactor:             4_000_000,
			}
		},
		"transfer fee": func(p *dbc.CreateConfigParams) {
			fixedSupply(&p.Parameters)
			p.Parameters.TokenType = uint8(dbc.TokenTypeToken2022)
			p.TransferFee = &dynamicbondingcurve.TransferFeeParameters{
				TransferFeeBasisPoints:             300,
				WithheldAuthority:                  uint8(dbc.TransferFeeWithheldAuthorityCreator),
				MigratedTransferFeeAuthorityOption: uint8(dbc.MigratedTransferFeeAuthorityPartner),
			}
		},
		"transfer hook": func(p *dbc.CreateConfigParams) {
			p.Parameters.TokenType = uint8(dbc.TokenTypeToken2022)
			p.Parameters.TokenUpdateAuthority = uint8(dbc.TokenAuthorityPartnerUpdateAndMint)
			p.TransferHookProgram = hookProgram
		},
		"quote token with a transfer fee": func(p *dbc.CreateConfigParams) {
			fixedSupply(&p.Parameters)
			p.QuoteMint = quoteWithFee
		},
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			createConfig(t, partner, change)
		})
	}
}

func TestCreateConfigFromBuiltCurve(t *testing.T) {
	t.Parallel()
	for settingsName, settings := range curveSettings(t) {
		for builderName, build := range curveBuilders(t) {
			t.Run(builderName+", "+settingsName, func(t *testing.T) {
				t.Parallel()
				params, err := build(settings)
				if err != nil {
					t.Fatal(err)
				}
				createConfig(t, newWallet(t), func(p *dbc.CreateConfigParams) { p.Parameters = params })
			})
		}
	}
}
