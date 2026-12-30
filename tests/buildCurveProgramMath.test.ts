import { expect, test, describe } from 'vitest'
import Decimal from 'decimal.js'
import {
    buildCurve,
    buildCurveWithLiquidityWeights,
    buildCurveWithMarketCap,
    buildCurveWithTwoSegments,
    getBaseTokenForSwap,
    getMigrationBaseToken,
    getMigrationQuoteAmountFromThreshold,
    getMigrationThresholdPrice,
    getSwapAmountWithBuffer,
    getTotalVestingAmount,
} from '../src/helpers'
import {
    ConfigParameters,
    MigratedCollectFeeMode,
    MigrationFeeOption,
    MigrationOption,
} from '../src'
import { curveBaseParams } from './utils/curve'

/** Pre-migration supply minus what the swap buffer, the migration base and vesting need, recomputed from the built config. */
function supplyAboveMinimum(config: ConfigParameters): bigint {
    const sqrtMigrationPrice = getMigrationThresholdPrice(
        config.migrationQuoteThreshold,
        config.sqrtStartPrice,
        config.curve
    )
    const swapBaseAmount = getBaseTokenForSwap(
        config.sqrtStartPrice,
        sqrtMigrationPrice,
        config.curve
    )
    const swapBaseAmountBuffer = getSwapAmountWithBuffer(
        swapBaseAmount,
        config.sqrtStartPrice,
        config.curve
    )
    const migrationBaseAmount = getMigrationBaseToken(
        getMigrationQuoteAmountFromThreshold(
            config.migrationQuoteThreshold,
            config.migrationFee.feePercentage
        ),
        sqrtMigrationPrice,
        config.migrationOption,
        config.migratedPoolFee.collectFeeMode
    )
    const minimumSupply =
        swapBaseAmountBuffer +
        migrationBaseAmount +
        getTotalVestingAmount(config.lockedVesting)
    return config.tokenSupply!.preMigrationTokenSupply - minimumSupply
}

describe('every curve builder reserves the supply the migration needs plus the leftover', () => {
    const collectFeeModes = [
        MigratedCollectFeeMode.QuoteToken,
        MigratedCollectFeeMode.Compounding,
    ]

    const baseParams = (collectFeeMode: MigratedCollectFeeMode) =>
        curveBaseParams({
            token: { leftover: 1_000 },
            migration: {
                migrationOption: MigrationOption.MET_DAMM_V2,
                migrationFeeOption: MigrationFeeOption.Customizable,
                migrationFee: { feePercentage: 3, creatorFeePercentage: 0 },
                migratedPoolFee: {
                    collectFeeMode,
                    dynamicFee: 0,
                    poolFeeBps: 100,
                },
            },
        })

    const liquidityWeights = Array.from({ length: 16 }, (_, i) =>
        new Decimal(1.2).pow(i).toNumber()
    )

    for (const collectFeeMode of collectFeeModes) {
        const builders: Array<[string, () => ConfigParameters]> = [
            [
                'buildCurve',
                () =>
                    buildCurve({
                        ...baseParams(collectFeeMode),
                        percentageSupplyOnMigration: 20,
                        migrationQuoteThreshold: 300,
                    }),
            ],
            [
                'buildCurveWithMarketCap',
                () =>
                    buildCurveWithMarketCap({
                        ...baseParams(collectFeeMode),
                        initialMarketCap: 30,
                        migrationMarketCap: 3_000,
                    }),
            ],
            [
                'buildCurveWithTwoSegments',
                () =>
                    buildCurveWithTwoSegments({
                        ...baseParams(collectFeeMode),
                        initialMarketCap: 30,
                        migrationMarketCap: 3_000,
                        percentageSupplyOnMigration: 20,
                    }),
            ],
            [
                'buildCurveWithLiquidityWeights',
                () =>
                    buildCurveWithLiquidityWeights({
                        ...baseParams(collectFeeMode),
                        initialMarketCap: 30,
                        migrationMarketCap: 3_000,
                        liquidityWeights,
                    }),
            ],
        ]

        for (const [name, build] of builders) {
            test(`${name} leaves only the leftover above the required supply (collect fee mode ${collectFeeMode})`, () => {
                const config = build()
                const gap = supplyAboveMinimum(config)
                const leftover = 1_000n * BigInt(10 ** 6)
                const excess = gap - leftover

                expect(gap >= 0n).toBe(true)
                expect((excess < 0n ? -excess : excess) <= 10_000n).toBe(true)
            })
        }
    }
})
