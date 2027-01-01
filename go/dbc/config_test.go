package dbc_test

import (
	"errors"
	"testing"

	bin "github.com/gagliardetto/binary"
	"github.com/gagliardetto/solana-go"

	"github.com/MeteoraAg/dynamic-bonding-curve-sdk/go/dbc"
	"github.com/MeteoraAg/dynamic-bonding-curve-sdk/go/dynamicbondingcurve"
)

func TestConfigRefused(t *testing.T) {
	compounding := curveSettings(t)["compounding"]
	compounding.Token.Type = dbc.TokenTypeToken2022
	valid := func() dbc.CreateConfigParams {
		params, err := dbc.BuildCurve(compounding, 20, 80*solana.LAMPORTS_PER_SOL)
		if err != nil {
			t.Fatal(err)
		}
		return dbc.CreateConfigParams{FeeClaimer: key(1), LeftoverReceiver: key(2), QuoteMint: solana.WrappedSol, Parameters: params}
	}
	if _, err := dbc.PreviewConfig(valid(), dbc.TokenTypeSPL); err != nil {
		t.Fatal(err)
	}
	type parameters = dynamicbondingcurve.ConfigParameters
	with := func(change func(*parameters)) func(*dbc.CreateConfigParams) {
		return func(p *dbc.CreateConfigParams) { change(&p.Parameters) }
	}
	for name, change := range map[string]func(*dbc.CreateConfigParams){
		"rate limiter":                               with(func(p *parameters) { p.PoolFees.BaseFee.BaseFeeMode = uint8(dbc.BaseFeeModeRateLimiter) }),
		"fee that drops too low":                     with(func(p *parameters) { p.PoolFees.BaseFee.ThirdFactor = 5_000 }),
		"half a fee scheduler":                       with(func(p *parameters) { p.PoolFees.BaseFee.SecondFactor = 0 }),
		"dynamic fee bin step":                       with(func(p *parameters) { p.PoolFees.DynamicFee.BinStep = 2 }),
		"dynamic fee filter":                         with(func(p *parameters) { p.PoolFees.DynamicFee.FilterPeriod = 120 }),
		"dynamic fee reduction":                      with(func(p *parameters) { p.PoolFees.DynamicFee.ReductionFactor = 10_001 }),
		"dynamic fee control":                        with(func(p *parameters) { p.PoolFees.DynamicFee.VariableFeeControl = 1 << 24 }),
		"collect fee mode":                           with(func(p *parameters) { p.CollectFeeMode = 2 }),
		"activation type":                            with(func(p *parameters) { p.ActivationType = 2 }),
		"token type":                                 with(func(p *parameters) { p.TokenType = 2 }),
		"5 decimals":                                 with(func(p *parameters) { p.TokenDecimal = 5 }),
		"10 decimals":                                with(func(p *parameters) { p.TokenDecimal = 10 }),
		"migration to DAMM v1":                       with(func(p *parameters) { p.MigrationOption = uint8(dbc.MigrationOptionDammV1) }),
		"creator trading fee":                        with(func(p *parameters) { p.CreatorTradingFeePercentage = 101 }),
		"pool creation fee":                          with(func(p *parameters) { p.PoolCreationFee = 999_999 }),
		"migration fee":                              with(func(p *parameters) { p.MigrationFee.FeePercentage = 100 }),
		"share of no migration fee":                  with(func(p *parameters) { p.MigrationFee.CreatorFeePercentage = 1 }),
		"migration fee option":                       with(func(p *parameters) { p.MigrationFeeOption = 7 }),
		"fixed migration fee with migrated pool fee": with(func(p *parameters) { p.MigrationFeeOption = uint8(dbc.MigrationFeeOptionFixedBps25) }),
		"migrated pool fee":                          with(func(p *parameters) { p.MigratedPoolFee.PoolFeeBps = 9 }),
		"migrated collect fee mode":                  with(func(p *parameters) { p.MigratedPoolFee.CollectFeeMode = 3 }),
		"compounding fee":                            with(func(p *parameters) { p.CompoundingFeeBps = 10_001 }),
		"compounding fee without compounding":        with(func(p *parameters) { p.MigratedPoolFee.CollectFeeMode = uint8(dbc.MigratedCollectFeeModeQuoteToken) }),
		"migrated base fee mode":                     with(func(p *parameters) { p.MigratedPoolBaseFeeMode = 2 }),
		"fixed fee with a scheduler":                 with(func(p *parameters) { p.MigratedPoolBaseFeeMode = uint8(dbc.MigratedBaseFeeModeFixed) }),
		"scheduler without expiration":               with(func(p *parameters) { p.MigratedPoolMarketCapFeeSchedulerParams.SchedulerExpirationDuration = 0 }),
		"liquidity shares under 100%":                with(func(p *parameters) { p.PartnerPermanentLockedLiquidityPercentage-- }),
		"liquidity that is not locked": with(func(p *parameters) {
			p.PartnerLiquidityPercentage, p.PartnerPermanentLockedLiquidityPercentage = 100, 0
			p.CreatorLiquidityPercentage, p.CreatorLiquidityVestingInfo = 0, dynamicbondingcurve.LiquidityVestingInfoParams{}
		}),
		"locked vesting without amount": with(func(p *parameters) { p.LockedVesting.Frequency = 1 }),
		"supply below what it needs":    with(func(p *parameters) { p.TokenSupply.PreMigrationTokenSupply /= 2 }),
		"supply that grows on migration": with(func(p *parameters) {
			p.TokenSupply.PostMigrationTokenSupply = p.TokenSupply.PreMigrationTokenSupply + 1
		}),
		"no migration quote threshold":  with(func(p *parameters) { p.MigrationQuoteThreshold = 0 }),
		"threshold over the curve":      with(func(p *parameters) { p.MigrationQuoteThreshold *= 2 }),
		"no curve":                      with(func(p *parameters) { p.Curve = nil }),
		"start below the lowest price":  with(func(p *parameters) { p.SqrtStartPrice = bin.Uint128{Lo: 4_295_048_015} }),
		"curve that falls":              with(func(p *parameters) { p.SqrtStartPrice = p.Curve[0].SqrtPrice }),
		"curve without liquidity":       with(func(p *parameters) { p.Curve[0].Liquidity = bin.Uint128{} }),
		"token authority":               with(func(p *parameters) { p.TokenUpdateAuthority = 5 }),
		"mint authority without a hook": with(func(p *parameters) { p.TokenUpdateAuthority = uint8(dbc.TokenAuthorityCreatorUpdateAndMint) }),
		"partner authority without a partner": func(p *dbc.CreateConfigParams) {
			p.FeeClaimer, p.Parameters.TokenUpdateAuthority = solana.PublicKey{}, uint8(dbc.TokenAuthorityPartnerUpdate)
		},
		"no leftover receiver": func(p *dbc.CreateConfigParams) { p.LeftoverReceiver = solana.PublicKey{} },
		"transfer fee": func(p *dbc.CreateConfigParams) {
			p.TransferFee = &dynamicbondingcurve.TransferFeeParameters{TransferFeeBasisPoints: 1_001}
		},
		"transfer fee of an SPL token": func(p *dbc.CreateConfigParams) {
			p.Parameters.TokenType = uint8(dbc.TokenTypeSPL)
			p.TransferFee = &dynamicbondingcurve.TransferFeeParameters{TransferFeeBasisPoints: 100}
		},
		"transfer fee of 0 for good": func(p *dbc.CreateConfigParams) {
			p.TransferFee = &dynamicbondingcurve.TransferFeeParameters{}
		},
		"transfer fee and hook": func(p *dbc.CreateConfigParams) {
			p.TransferFee, p.TransferHookProgram = &dynamicbondingcurve.TransferFeeParameters{TransferFeeBasisPoints: 100}, key(9)
		},
		"token program as the hook": func(p *dbc.CreateConfigParams) { p.TransferHookProgram = solana.TokenProgramID },
	} {
		t.Run(name, func(t *testing.T) {
			params := valid()
			change(&params)
			if _, err := dbc.PreviewConfig(params, dbc.TokenTypeSPL); !errors.Is(err, dbc.ErrInvalidParameter) {
				t.Errorf("error = %v, want ErrInvalidParameter", err)
			}
		})
	}
}
