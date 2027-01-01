// Writes quotes.json and curves.json, which the Go tests compare with:
//   pnpm exec tsx go/dbc/testdata/vectors.ts
import { writeFileSync } from 'node:fs'
import { address, type Account } from '@solana/kit'
import { type Mint } from '@solana-program/token-2022'
import {
    ActivationType,
    BaseFeeMode,
    CollectFeeMode,
    DammV2BaseFeeMode,
    DammV2DynamicFeeMode,
    MigratedCollectFeeMode,
    MigrationFeeOption,
    MigrationOption,
    SwapMode,
    TokenAuthorityOption,
    TokenDecimal,
    TokenType,
    buildCurve,
    buildCurveWithCustomSqrtPrices,
    buildCurveWithLiquidityWeights,
    buildCurveWithMarketCap,
    buildCurveWithMidPrice,
    buildCurveWithTwoSegments,
    createSqrtPrices,
    getMigrationThresholdPrice,
    getPoolConfigDecoder,
    getPoolConfigEncoder,
    getQuoteReserveFromNextSqrtPrice,
    getVirtualPoolDecoder,
    getVirtualPoolEncoder,
    type BuildCurveBaseParams,
    type ConfigParameters,
} from '../../../src'
import {
    swapQuoteExactIn,
    swapQuoteExactOut,
    swapQuotePartialFill,
} from '../../../src/math/swapQuote'

const POOL_SIZE = 424
const CONFIG_SIZE = 1048
const ACTIVATION_POINT = 1_000n
const QUOTE_MINT = address('EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v')

let seed = 20_270_101n
function random(min: bigint, max: bigint): bigint {
    seed =
        (seed * 6_364_136_223_846_793_005n + 1_442_695_040_888_963_407n) %
        (1n << 64n)
    return min + ((seed >> 16n) * (max - min + 1n)) / (1n << 48n)
}

type Case = Record<string, unknown>

// A failed quote is part of the vectors too, as an error.
function attempt(compute: () => Case): Case {
    try {
        return compute()
    } catch {
        return { error: true }
    }
}

const cliffFeeNumerator = 100_000_000n
const baseFees = {
    fixed: {
        cliffFeeNumerator,
        firstFactor: 0,
        secondFactor: 0n,
        thirdFactor: 0n,
        baseFeeMode: BaseFeeMode.FeeSchedulerLinear,
    },
    linear: {
        cliffFeeNumerator,
        firstFactor: 50,
        secondFactor: 60n,
        thirdFactor: 1_900_000n,
        baseFeeMode: BaseFeeMode.FeeSchedulerLinear,
    },
    exponential: {
        cliffFeeNumerator,
        firstFactor: 50,
        secondFactor: 60n,
        thirdFactor: 250n,
        baseFeeMode: BaseFeeMode.FeeSchedulerExponential,
    },
    rateLimiter: {
        cliffFeeNumerator,
        firstFactor: 150,
        secondFactor: 600n,
        thirdFactor: 200_000_000n,
        baseFeeMode: BaseFeeMode.RateLimiter,
    },
}

function createConfig(
    baseFee: (typeof baseFees)[keyof typeof baseFees],
    collectFeeMode: CollectFeeMode,
    dynamicFee: boolean,
    transferFeeBasisPoints: number
) {
    const empty = getPoolConfigDecoder().decode(new Uint8Array(CONFIG_SIZE))
    const sqrtStartPrice = random(1n << 54n, 1n << 56n)
    const curve = [...empty.curve]
    let sqrtPrice = sqrtStartPrice
    for (let i = 0; i < 4; i++) {
        sqrtPrice = (sqrtPrice * random(110n, 160n)) / 100n
        curve[i] = { sqrtPrice, liquidity: random(1n << 105n, 1n << 107n) }
    }
    const live = curve.slice(0, 4)
    const capacity = getQuoteReserveFromNextSqrtPrice(sqrtPrice, {
        sqrtStartPrice,
        curve: live,
    })
    const migrationQuoteThreshold = random(capacity / 2n, capacity)
    return {
        ...empty,
        quoteMint: QUOTE_MINT,
        poolFees: {
            ...empty.poolFees,
            baseFee: { ...empty.poolFees.baseFee, ...baseFee },
            dynamicFee: {
                ...empty.poolFees.dynamicFee,
                initialized: dynamicFee ? 1 : 0,
                binStep: 1,
                variableFeeControl: 50_000,
            },
        },
        collectFeeMode,
        quoteTokenFlag: TokenType.Token2022,
        transferFeeFlag: transferFeeBasisPoints > 0 ? 1 : 0,
        transferFeeBasisPoints,
        enableFirstSwapWithMinFee: 1,
        migrationQuoteThreshold,
        migrationSqrtPrice: getMigrationThresholdPrice(
            migrationQuoteThreshold,
            sqrtStartPrice,
            live
        ),
        sqrtStartPrice,
        curve,
    }
}

function createPool(config: ReturnType<typeof createConfig>, isNew: boolean) {
    const empty = getVirtualPoolDecoder().decode(new Uint8Array(POOL_SIZE))
    const sqrtPrice = isNew
        ? config.sqrtStartPrice
        : random(config.sqrtStartPrice, config.migrationSqrtPrice - 1n)
    return {
        ...empty,
        poolState: {
            ...empty.poolState,
            sqrtPrice,
            quoteReserve: getQuoteReserveFromNextSqrtPrice(sqrtPrice, config),
            activationPoint: ACTIVATION_POINT,
            hasSwap: isNew ? 0 : 1,
            volatilityTracker: {
                ...empty.poolState.volatilityTracker,
                volatilityAccumulator: isNew ? 0n : random(0n, 14_460_000n),
            },
        },
    }
}

function quoteMintWithFee(transferFeeBasisPoints: number, maximumFee: bigint) {
    const fee = { epoch: 0n, maximumFee, transferFeeBasisPoints }
    return {
        address: QUOTE_MINT,
        data: {
            extensions: {
                __option: 'Some',
                value: [
                    {
                        __kind: 'TransferFeeConfig',
                        olderTransferFee: fee,
                        newerTransferFee: fee,
                    },
                ],
            },
        },
    } as unknown as Account<Mint>
}

const swapQuotes = {
    [SwapMode.ExactIn]: swapQuoteExactIn,
    [SwapMode.PartialFill]: swapQuotePartialFill,
    [SwapMode.ExactOut]: swapQuoteExactOut,
}

const pools: Case[] = []
for (const [baseFeeName, baseFee] of Object.entries(baseFees)) {
    for (const collectFeeMode of [
        CollectFeeMode.QuoteToken,
        CollectFeeMode.OutputToken,
    ]) {
        for (const dynamicFee of [false, true]) {
            for (const transferFee of [false, true]) {
                const config = createConfig(
                    baseFee,
                    collectFeeMode,
                    dynamicFee,
                    transferFee ? 137 : 0
                )
                const pool = createPool(config, random(0n, 3n) === 0n)
                const quoteTransferFee = {
                    bps: transferFee ? 25 : 0,
                    max: transferFee ? random(1_000n, 1n << 30n) : 0n,
                }
                const swaps: Case[] = []
                for (const sell of [true, false]) {
                    for (const mode of [
                        SwapMode.ExactIn,
                        SwapMode.PartialFill,
                        SwapMode.ExactOut,
                    ] as const) {
                        for (let i = 0; i < 3; i++) {
                            const isQuote =
                                sell === (mode === SwapMode.ExactOut)
                            const reserve = config.migrationQuoteThreshold
                            const amount = isQuote
                                ? random(1_000n, reserve)
                                : random(1_000n, reserve << 16n)
                            const currentPoint =
                                ACTIVATION_POINT + random(0n, 4_000n)
                            const hasReferral = random(0n, 1n) === 1n
                            const withPoolCreation = random(0n, 1n) === 1n
                            const slippageBps = Number(random(0n, 500n))
                            swaps.push({
                                sell,
                                mode,
                                amount,
                                currentPoint,
                                hasReferral,
                                withPoolCreation,
                                slippageBps,
                                want: attempt(() => {
                                    const {
                                        minimumAmountOut,
                                        maximumAmountIn,
                                        ...result
                                    } = swapQuotes[mode](
                                        pool,
                                        config,
                                        sell,
                                        amount,
                                        slippageBps,
                                        hasReferral,
                                        currentPoint,
                                        withPoolCreation,
                                        {
                                            currentEpoch: 1n,
                                            quoteMint: quoteMintWithFee(
                                                quoteTransferFee.bps,
                                                quoteTransferFee.max
                                            ),
                                        }
                                    )
                                    return {
                                        ...result,
                                        threshold:
                                            minimumAmountOut ?? maximumAmountIn,
                                    }
                                }),
                            })
                        }
                    }
                }
                pools.push({
                    name: `${baseFeeName}/${CollectFeeMode[collectFeeMode]}/${dynamicFee ? 'dynamic' : 'static'}/${transferFee ? 'transfer fee' : 'no transfer fee'}`,
                    config: Buffer.from(
                        getPoolConfigEncoder().encode(config)
                    ).toString('base64'),
                    pool: Buffer.from(
                        getVirtualPoolEncoder().encode(pool)
                    ).toString('base64'),
                    quoteTransferFee,
                    swaps,
                })
            }
        }
    }
}

const noVesting = {
    totalLockedVestingAmount: 0,
    numberOfVestingPeriod: 0,
    cliffUnlockAmount: 0,
    totalVestingDuration: 0,
    cliffDurationFromMigrationTime: 0,
}

// The settings of curveSettings in buildcurve_test.go.
const base: BuildCurveBaseParams = {
    token: {
        tokenType: TokenType.SPLToken,
        tokenBaseDecimal: TokenDecimal.SIX,
        tokenQuoteDecimal: TokenDecimal.NINE,
        tokenAuthorityOption: TokenAuthorityOption.Immutable,
        totalTokenSupply: 1_000_000_000,
        leftover: 0,
    },
    fee: {
        baseFeeParams: {
            baseFeeMode: BaseFeeMode.FeeSchedulerExponential,
            feeSchedulerParam: {
                startingFeeBps: 5_000,
                endingFeeBps: 120,
                numberOfPeriod: 60,
                totalDuration: 3_600,
            },
        },
        dynamicFeeEnabled: true,
        collectFeeMode: CollectFeeMode.QuoteToken,
        creatorTradingFeePercentage: 30,
        poolCreationFee: 0.01,
        enableFirstSwapWithMinFee: true,
    },
    migration: {
        migrationOption: MigrationOption.MET_DAMM_V2,
        migrationFeeOption: MigrationFeeOption.FixedBps100,
        migrationFee: { feePercentage: 0, creatorFeePercentage: 0 },
    },
    liquidityDistribution: {
        partnerLiquidityPercentage: 0,
        partnerPermanentLockedLiquidityPercentage: 50,
        creatorLiquidityPercentage: 20,
        creatorPermanentLockedLiquidityPercentage: 0,
        creatorLiquidityVestingInfoParams: {
            vestingPercentage: 30,
            bpsPerPeriod: 100,
            numberOfPeriods: 90,
            cliffDurationFromMigrationTime: 86_400,
            totalDuration: 90 * 86_400,
        },
    },
    lockedVesting: noVesting,
    activationType: ActivationType.Timestamp,
}

const variants: Record<string, BuildCurveBaseParams> = {
    plain: base,
    'vesting, leftover and migration fee': {
        ...base,
        token: { ...base.token, leftover: 50_000_000 },
        lockedVesting: {
            totalLockedVestingAmount: 100_000_000,
            numberOfVestingPeriod: 7,
            cliffUnlockAmount: 10_000_000,
            totalVestingDuration: 7 * 86_400,
            cliffDurationFromMigrationTime: 3_600,
        },
        migration: {
            ...base.migration,
            migrationFee: { feePercentage: 15, creatorFeePercentage: 40 },
        },
    },
    compounding: {
        ...base,
        migration: {
            ...base.migration,
            migrationFeeOption: MigrationFeeOption.Customizable,
            migratedPoolFee: {
                collectFeeMode: MigratedCollectFeeMode.Compounding,
                dynamicFee: DammV2DynamicFeeMode.Enabled,
                poolFeeBps: 400,
                compoundingFeeBps: 5_000,
                baseFeeMode: DammV2BaseFeeMode.FeeMarketCapSchedulerExponential,
                marketCapFeeSchedulerParams: {
                    endingBaseFeeBps: 50,
                    numberOfPeriod: 20,
                    priceMultiple: 30,
                    schedulerExpirationDuration: 30 * 86_400,
                },
            },
        },
    },
}

const liquidityWeights = Array.from({ length: 16 }, (_, i) => 1.2 ** i)
const builders: Record<
    string,
    (params: BuildCurveBaseParams) => ConfigParameters
> = {
    percentage: (params) =>
        buildCurve({
            ...params,
            percentageSupplyOnMigration: 17.5,
            migrationQuoteThreshold: 85,
        }),
    marketCap: (params) =>
        buildCurveWithMarketCap({
            ...params,
            initialMarketCap: 30,
            migrationMarketCap: 420,
        }),
    twoSegments: (params) =>
        buildCurveWithTwoSegments({
            ...params,
            initialMarketCap: 30,
            migrationMarketCap: 420,
            percentageSupplyOnMigration: 20,
        }),
    midPrice: (params) =>
        buildCurveWithMidPrice({
            ...params,
            initialMarketCap: 30,
            migrationMarketCap: 420,
            midPrice: 0.0000001,
            percentageSupplyOnMigration: 20,
        }),
    liquidityWeights: (params) =>
        buildCurveWithLiquidityWeights({
            ...params,
            initialMarketCap: 30,
            migrationMarketCap: 420,
            liquidityWeights,
        }),
    customSqrtPrices: (params) =>
        buildCurveWithCustomSqrtPrices({
            ...params,
            sqrtPrices: createSqrtPrices(
                [0.00000003, 0.00000005, 0.0000002, 0.0000009],
                TokenDecimal.SIX,
                TokenDecimal.NINE
            ),
            liquidityWeights: [2, 1, 1.5],
        }),
}

const curves = Object.entries(variants).flatMap(([settings, params]) =>
    Object.entries(builders).map(([builder, build]) => ({
        settings,
        builder,
        config: { ...build(params), padding: undefined },
    }))
)

// The fields that Go decodes from a string, like every 128-bit integer.
const u128Fields = new Set([
    'binStepU128',
    'liquidity',
    'nextSqrtPrice',
    'sqrtPrice',
    'sqrtStartPrice',
])

function toJson(vectors: unknown): string {
    const json = JSON.stringify(
        vectors,
        (key, value) => {
            if (typeof value !== 'bigint') return value
            if (u128Fields.has(key)) return value.toString()
            if (value > Number.MAX_SAFE_INTEGER) {
                throw new Error(`${key} is too large for a JSON number`)
            }
            return Number(value)
        },
        1
    )
    return json + '\n'
}

writeFileSync(new URL('quotes.json', import.meta.url), toJson(pools))
writeFileSync(new URL('curves.json', import.meta.url), toJson(curves))
