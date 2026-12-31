import { describe, expect, test } from 'vitest'
import { generateKeyPairSigner } from '@solana/kit'
import {
    buildCurve,
    DammV2BaseFeeMode,
    DammV2DynamicFeeMode,
    MigratedCollectFeeMode,
    MigrationFeeOption,
    DEFAULT_ADDRESS,
    MigrationOption,
    TokenAuthorityOption,
    TokenType,
    validateCompoundingFeeBps,
    validateConfigParameters,
    validateMigratedPoolFee,
} from '../src'
import { curveBaseParams } from './utils/curve'

const baseParams = curveBaseParams({
    token: {
        tokenType: TokenType.Token2022,
        tokenAuthorityOption: TokenAuthorityOption.PartnerUpdateAuthority,
    },
})

const leftoverReceiver = (await generateKeyPairSigner()).address

describe('validateConfigParameters', () => {
    const config = {
        ...buildCurve({
            ...baseParams,
            percentageSupplyOnMigration: 20,
            migrationQuoteThreshold: 100,
        }),
        leftoverReceiver,
    }

    test('a Token-2022 partner update authority only needs a non-default fee claimer when one is given', async () => {
        const feeClaimer = (await generateKeyPairSigner()).address
        expect(() => validateConfigParameters(config)).not.toThrow()
        expect(() =>
            validateConfigParameters(config, { feeClaimer })
        ).not.toThrow()
        expect(() =>
            validateConfigParameters(config, { feeClaimer: DEFAULT_ADDRESS })
        ).toThrow('Invalid fee claimer')
    })

    test('rejects a default leftover receiver as InvalidLeftoverAddress', () => {
        expect(() =>
            validateConfigParameters({
                ...config,
                leftoverReceiver: DEFAULT_ADDRESS,
            })
        ).toThrow('Invalid leftover address')
    })

    test('rejects fractional percentages and bps, which the encoder would cut to an integer', () => {
        const partnerLiquidityVestingInfo = {
            vestingPercentage: 20,
            bpsPerPeriod: 100,
            numberOfPeriods: 10,
            cliffDurationFromMigrationTime: 0,
            frequency: 10,
        }
        const withVesting = {
            ...config,
            partnerPermanentLockedLiquidityPercentage: 80,
            partnerLiquidityVestingInfo,
        }
        expect(() => validateConfigParameters(withVesting)).not.toThrow()
        for (const fractional of [{ bpsPerPeriod: 100.5 }, { frequency: 10.5 }])
            expect(() =>
                validateConfigParameters({
                    ...withVesting,
                    partnerLiquidityVestingInfo: {
                        ...partnerLiquidityVestingInfo,
                        ...fractional,
                    },
                })
            ).toThrow('Invalid partner liquidity vesting info')
        expect(() =>
            validateConfigParameters({
                ...config,
                creatorTradingFeePercentage: 12.5,
            })
        ).toThrow('must be a whole number between 0 and 100')
    })

    test('checks the curve shape before running curve math on it', () => {
        expect(() =>
            validateConfigParameters({ ...config, curve: [] })
        ).toThrow('Invalid curve')
        expect(() =>
            validateConfigParameters({
                ...config,
                curve: [
                    { ...config.curve[0], sqrtPrice: config.sqrtStartPrice },
                ],
            })
        ).toThrow('Invalid curve')
    })
})

describe('validateCompoundingFeeBps', () => {
    test('Compounding allows 0 to 10_000 bps', () => {
        expect(
            validateCompoundingFeeBps(MigratedCollectFeeMode.Compounding, 500)
        ).toBe(true)
        expect(
            validateCompoundingFeeBps(MigratedCollectFeeMode.Compounding, 0)
        ).toBe(true)
        expect(
            validateCompoundingFeeBps(MigratedCollectFeeMode.Compounding, 10001)
        ).toBe(false)
        expect(
            validateCompoundingFeeBps(MigratedCollectFeeMode.Compounding, 500.5)
        ).toBe(false)
    })

    test('other modes require 0 bps', () => {
        expect(
            validateCompoundingFeeBps(MigratedCollectFeeMode.QuoteToken, 0)
        ).toBe(true)
        expect(
            validateCompoundingFeeBps(MigratedCollectFeeMode.OutputToken, 0)
        ).toBe(true)
        expect(
            validateCompoundingFeeBps(MigratedCollectFeeMode.QuoteToken, 100)
        ).toBe(false)
        expect(
            validateCompoundingFeeBps(MigratedCollectFeeMode.OutputToken, 250)
        ).toBe(false)
    })
})

describe('validateMigratedPoolFee', () => {
    const compounding = {
        collectFeeMode: MigratedCollectFeeMode.Compounding,
        dynamicFee: DammV2DynamicFeeMode.Enabled,
        poolFeeBps: 300,
    }

    test.each([500, 0, undefined])(
        'Compounding with compoundingFeeBps %s passes',
        (compoundingFeeBps) => {
            expect(
                validateMigratedPoolFee(
                    compounding,
                    MigrationOption.MET_DAMM_V2,
                    MigrationFeeOption.Customizable,
                    undefined,
                    compoundingFeeBps
                )
            ).toBe(true)
        }
    )

    test('a fractional poolFeeBps fails', () => {
        expect(
            validateMigratedPoolFee(
                { ...compounding, poolFeeBps: 300.5 },
                MigrationOption.MET_DAMM_V2,
                MigrationFeeOption.Customizable
            )
        ).toBe(false)
    })

    test('a non-compounding mode with a compounding fee fails', () => {
        expect(
            validateMigratedPoolFee(
                {
                    ...compounding,
                    collectFeeMode: MigratedCollectFeeMode.QuoteToken,
                },
                MigrationOption.MET_DAMM_V2,
                MigrationFeeOption.Customizable,
                undefined,
                100
            )
        ).toBe(false)
    })

    test('a linear market cap scheduler that reduces past the cliff fee fails', () => {
        expect(
            validateMigratedPoolFee(
                {
                    collectFeeMode: MigratedCollectFeeMode.QuoteToken,
                    dynamicFee: DammV2DynamicFeeMode.Disabled,
                    poolFeeBps: 300,
                },
                MigrationOption.MET_DAMM_V2,
                MigrationFeeOption.Customizable,
                {
                    numberOfPeriod: 1,
                    sqrtPriceStepBps: 100,
                    schedulerExpirationDuration: 3600,
                    reductionFactor: 30_000_001n,
                },
                0,
                DammV2BaseFeeMode.FeeMarketCapSchedulerLinear
            )
        ).toBe(false)
    })

    test('a market cap scheduler needs a whole expiration and a whole sqrtPriceStepBps that fits a u16', () => {
        const withScheduler = (
            sqrtPriceStepBps: number,
            schedulerExpirationDuration = 3600
        ) =>
            validateMigratedPoolFee(
                {
                    collectFeeMode: MigratedCollectFeeMode.QuoteToken,
                    dynamicFee: DammV2DynamicFeeMode.Disabled,
                    poolFeeBps: 1000,
                },
                MigrationOption.MET_DAMM_V2,
                MigrationFeeOption.Customizable,
                {
                    numberOfPeriod: 4,
                    sqrtPriceStepBps,
                    schedulerExpirationDuration,
                    reductionFactor: 9_000_000n,
                },
                0,
                DammV2BaseFeeMode.FeeMarketCapSchedulerLinear
            )
        expect(withScheduler(65_535)).toBe(true)
        expect(withScheduler(65_536)).toBe(false)
        expect(withScheduler(100.5)).toBe(false)
        expect(withScheduler(100, 3600.5)).toBe(false)
    })
})
