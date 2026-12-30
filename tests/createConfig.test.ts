import { generateKeyPairSigner, type KeyPairSigner } from '@solana/kit'
import type { LiteSVM } from 'litesvm'
import { test, describe, beforeEach, expect } from 'vitest'
import { buildTestCurveConfig } from './utils/common'
import { curveBaseParams } from './utils/curve'
import { createSvmRpc } from './utils/rpc'
import {
    createAndFundWallet,
    initializeSVM,
    sendTransaction,
} from './utils/svm'
import {
    createMint,
    createNativeMint,
    getOrCreateAssociatedTokenAccount,
    mintTo,
} from './utils/token'
import {
    ActivationType,
    BaseFeeMode,
    buildCurve,
    buildCurveWithCustomSqrtPrices,
    buildCurveWithLiquidityWeights,
    buildCurveWithMidPrice,
    buildCurveWithTwoSegments,
    calculateLockedLiquidityBpsAtTime,
    CollectFeeMode,
    createSqrtPrices,
    DammV2BaseFeeMode,
    DammV2DynamicFeeMode,
    deriveDbcPoolAddress,
    deriveTokenBadgeAddress,
    ConfigParameters,
    DynamicBondingCurveClient,
    MigratedCollectFeeMode,
    getVestingLockedLiquidityBpsAtNSeconds,
    MigratedTransferFeeAuthorityOption,
    MigrationFeeOption,
    MigrationOption,
    NATIVE_MINT,
    TransferFeeWithheldAuthority,
    TokenDecimal,
    TokenType,
    TokenAuthorityOption,
    validateConfigParameters,
} from '../src'
import { MIN_LOCKED_LIQUIDITY_BPS, SECONDS_PER_DAY } from '../src/constants'

const leftoverReceiver = (await generateKeyPairSigner()).address

describe('createConfig tests', { timeout: 60000 }, () => {
    let svm: LiteSVM
    let partner: KeyPairSigner
    let dbcClient: DynamicBondingCurveClient

    beforeEach(async () => {
        svm = initializeSVM()
        createNativeMint(svm)
        partner = await createAndFundWallet(svm)

        dbcClient = new DynamicBondingCurveClient(createSvmRpc(svm))
    })

    test('createConfig', async () => {
        const curveConfig = buildTestCurveConfig()
        const config = await generateKeyPairSigner()
        const { instructions } = await dbcClient.partner.createConfig({
            config,
            feeClaimer: partner.address,
            leftoverReceiver: partner.address,
            payer: partner,
            quoteMint: NATIVE_MINT,
            ...curveConfig,
        })
        await sendTransaction(svm, instructions, partner)

        const configState = await dbcClient.state.getPoolConfig(config.address)
        expect(configState).not.toBeNull()
        expect(configState!.version).toBe(1)
        expect(configState!.transferFeeFlag).toBe(0)
    })

    test('createConfig includes tokenBadge remaining account when provided', async () => {
        const curveConfig = buildTestCurveConfig()
        const config = await generateKeyPairSigner()
        const tokenBadge = await deriveTokenBadgeAddress(NATIVE_MINT)
        const { instructions } = await dbcClient.partner.createConfig({
            config,
            feeClaimer: partner.address,
            leftoverReceiver: partner.address,
            payer: partner,
            quoteMint: NATIVE_MINT,
            tokenBadge,
            ...curveConfig,
        })

        const createConfigIx = instructions[0]
        expect(
            createConfigIx.accounts?.some(
                (account) => account.address === tokenBadge
            )
        ).toBe(true)
        expect(await dbcClient.state.getTokenBadge(NATIVE_MINT)).toBeNull()
    })

    test('createConfig with output token fee mode', async () => {
        const outputTokenCurveConfig = buildTestCurveConfig({
            migratedPoolFee: {
                collectFeeMode: MigratedCollectFeeMode.OutputToken,
                dynamicFee: DammV2DynamicFeeMode.Enabled,
                poolFeeBps: 120,
                baseFeeMode: DammV2BaseFeeMode.FeeTimeSchedulerLinear,
            },
        })

        const config = await generateKeyPairSigner()
        const { instructions } = await dbcClient.partner.createConfig({
            config,
            feeClaimer: partner.address,
            leftoverReceiver: partner.address,
            payer: partner,
            quoteMint: NATIVE_MINT,
            ...outputTokenCurveConfig,
        })
        await sendTransaction(svm, instructions, partner)

        const configState = await dbcClient.state.getPoolConfig(config.address)
        expect(configState!.migratedCollectFeeMode).toBe(
            MigratedCollectFeeMode.OutputToken
        )
        expect(configState!.migratedCompoundingFeeBps).toBe(0)
        expect(configState!.migratedPoolFeeBps).toBe(120)
        expect(configState!.migratedDynamicFee).toBe(
            DammV2DynamicFeeMode.Enabled
        )
        expect(configState!.migratedPoolBaseFeeMode).toBe(
            DammV2BaseFeeMode.FeeTimeSchedulerLinear
        )
    })

    test('createConfig with compounding fee mode', async () => {
        const compoundingCurveConfig = buildTestCurveConfig({
            migratedPoolFee: {
                collectFeeMode: MigratedCollectFeeMode.Compounding,
                dynamicFee: DammV2DynamicFeeMode.Enabled,
                poolFeeBps: 120,
                compoundingFeeBps: 500,
                baseFeeMode: DammV2BaseFeeMode.FeeTimeSchedulerLinear,
            },
        })

        const config = await generateKeyPairSigner()
        const { instructions } = await dbcClient.partner.createConfig({
            config,
            feeClaimer: partner.address,
            leftoverReceiver: partner.address,
            payer: partner,
            quoteMint: NATIVE_MINT,
            ...compoundingCurveConfig,
        })
        await sendTransaction(svm, instructions, partner)

        const configState = await dbcClient.state.getPoolConfig(config.address)
        expect(configState!.migratedCollectFeeMode).toBe(
            MigratedCollectFeeMode.Compounding
        )
        expect(configState!.migratedCompoundingFeeBps).toBe(500)
        expect(configState!.migratedPoolFeeBps).toBe(120)
        expect(configState!.migratedDynamicFee).toBe(
            DammV2DynamicFeeMode.Enabled
        )
        expect(configState!.migratedPoolBaseFeeMode).toBe(
            DammV2BaseFeeMode.FeeTimeSchedulerLinear
        )
    })

    describe('a leftover of 0', () => {
        const marketCaps = { initialMarketCap: 266.7, migrationMarketCap: 8446 }
        const base = curveBaseParams({
            token: {
                tokenBaseDecimal: TokenDecimal.SEVEN,
                tokenQuoteDecimal: TokenDecimal.SEVEN,
                leftover: 0,
            },
        })
        const prices = [266.7, 1000, 8446].map((cap) => cap / 1_000_000_000)

        const builders: [string, () => ConfigParameters][] = [
            [
                'buildCurveWithTwoSegments',
                () =>
                    buildCurveWithTwoSegments({
                        ...base,
                        ...marketCaps,
                        percentageSupplyOnMigration: 5,
                    }),
            ],
            [
                'buildCurveWithMidPrice',
                () =>
                    buildCurveWithMidPrice({
                        ...base,
                        ...marketCaps,
                        midPrice: 0.0000006,
                        percentageSupplyOnMigration: 5,
                    }),
            ],
            [
                'buildCurveWithLiquidityWeights',
                () =>
                    buildCurveWithLiquidityWeights({
                        ...base,
                        ...marketCaps,
                        liquidityWeights: Array(16).fill(1),
                    }),
            ],
            [
                'buildCurveWithCustomSqrtPrices',
                () =>
                    buildCurveWithCustomSqrtPrices({
                        ...base,
                        sqrtPrices: createSqrtPrices(
                            prices,
                            TokenDecimal.SEVEN,
                            TokenDecimal.SEVEN
                        ),
                    }),
            ],
        ]

        test.each(builders)(
            '%s builds a config the program accepts',
            async (_name, build) => {
                const quoteMint = await createMint(
                    svm,
                    partner,
                    TokenDecimal.SEVEN
                )
                const config = await generateKeyPairSigner()
                const { instructions } = await dbcClient.partner.createConfig({
                    config,
                    feeClaimer: partner.address,
                    leftoverReceiver,
                    payer: partner,
                    quoteMint,
                    ...build(),
                })
                await sendTransaction(svm, instructions, partner)
                expect(
                    await dbcClient.state.getPoolConfig(config.address)
                ).not.toBeNull()
            }
        )
    })

    test('createConfig, createPool, and swap with a 5-decimal quote mint', async () => {
        const quoteMint = await createMint(svm, partner, 5)
        const migrationQuoteThreshold = 1_000_000_000
        const curveConfig = buildCurve({
            token: {
                tokenType: TokenType.SPLToken,
                tokenBaseDecimal: TokenDecimal.SIX,
                tokenQuoteDecimal: 5,
                tokenAuthorityOption: TokenAuthorityOption.Immutable,
                totalTokenSupply: 1_000_000_000,
                leftover: 0,
            },
            fee: {
                baseFeeParams: {
                    baseFeeMode: BaseFeeMode.FeeSchedulerLinear,
                    feeSchedulerParam: {
                        startingFeeBps: 100,
                        endingFeeBps: 100,
                        numberOfPeriod: 0,
                        totalDuration: 0,
                    },
                },
                dynamicFeeEnabled: false,
                collectFeeMode: CollectFeeMode.QuoteToken,
                creatorTradingFeePercentage: 0,
                poolCreationFee: 0,
                enableFirstSwapWithMinFee: false,
            },
            migration: {
                migrationOption: MigrationOption.MET_DAMM_V2,
                migrationFeeOption: MigrationFeeOption.FixedBps100,
                migrationFee: {
                    feePercentage: 0,
                    creatorFeePercentage: 0,
                },
            },
            liquidityDistribution: {
                partnerLiquidityPercentage: 0,
                partnerPermanentLockedLiquidityPercentage: 100,
                creatorLiquidityPercentage: 0,
                creatorPermanentLockedLiquidityPercentage: 0,
            },
            lockedVesting: {
                totalLockedVestingAmount: 0,
                numberOfVestingPeriod: 0,
                cliffUnlockAmount: 0,
                totalVestingDuration: 0,
                cliffDurationFromMigrationTime: 0,
            },
            activationType: ActivationType.Timestamp,
            percentageSupplyOnMigration: 20,
            migrationQuoteThreshold,
        })

        const config = await generateKeyPairSigner()
        const { instructions } = await dbcClient.partner.createConfig({
            config,
            feeClaimer: partner.address,
            leftoverReceiver: partner.address,
            payer: partner,
            quoteMint,
            ...curveConfig,
        })

        await sendTransaction(svm, instructions, partner)

        const baseMint = await generateKeyPairSigner()
        const { instructions: createPoolInstructions } =
            await dbcClient.creator.createPool({
                baseMint,
                config: config.address,
                name: 'TEST',
                symbol: 'TEST',
                uri: 'https://ipfs.io/ipfs/QmdcU6CRSNr6qYmyQAGjvFyZajEs9W1GH51rddCFw7S6p2',
                payer: partner,
                poolCreator: partner,
            })
        await sendTransaction(svm, createPoolInstructions, partner)

        const amountIn = 1_000_000n * 10n ** 5n
        const partnerQuoteAccount = await getOrCreateAssociatedTokenAccount(
            svm,
            partner,
            quoteMint,
            partner.address
        )
        await mintTo(svm, partner, quoteMint, partnerQuoteAccount, amountIn)

        const pool = await deriveDbcPoolAddress(
            quoteMint,
            baseMint.address,
            config.address
        )
        const { instructions: swapInstructions } = await dbcClient.pool.swap({
            amountIn,
            minimumAmountOut: 1n,
            swapBaseForQuote: false,
            owner: partner,
            pool,
            referralTokenAccount: null,
            payer: partner,
        })
        await sendTransaction(svm, swapInstructions, partner)

        const configState = await dbcClient.state.getPoolConfig(config.address)
        expect(configState!.quoteMint).toBe(quoteMint)
        expect(configState!.migrationQuoteThreshold).toBe(
            BigInt(migrationQuoteThreshold) * 10n ** 5n
        )

        const virtualPool = await dbcClient.state.getPool(pool)
        expect(virtualPool!.poolState.quoteReserve > 0n).toBe(true)
    })

    test('createConfig2 with a base transfer fee', async () => {
        const curveConfig = buildTestCurveConfig({
            migratedPoolFee: {
                collectFeeMode: MigratedCollectFeeMode.Compounding,
                dynamicFee: DammV2DynamicFeeMode.Enabled,
                poolFeeBps: 120,
                compoundingFeeBps: 0,
                baseFeeMode: DammV2BaseFeeMode.FeeTimeSchedulerLinear,
            },
        })
        curveConfig.tokenType = TokenType.Token2022

        const config = await generateKeyPairSigner()
        const { instructions } = await dbcClient.partner.createConfig2({
            config,
            feeClaimer: partner.address,
            leftoverReceiver: partner.address,
            payer: partner,
            quoteMint: NATIVE_MINT,
            transferFeeParameters: {
                transferFeeBasisPoints: 250,
                withheldAuthority: TransferFeeWithheldAuthority.Partner,
                migratedTransferFeeAuthorityOption:
                    MigratedTransferFeeAuthorityOption.Immutable,
            },
            ...curveConfig,
        })
        await sendTransaction(svm, instructions, partner)

        const configState = await dbcClient.state.getPoolConfig(config.address)
        expect(configState!.version).toBe(1)
        expect(configState!.transferFeeFlag).toBe(1)
        expect(configState!.transferFeeBasisPoints).toBe(250)
        expect(configState!.transferFeeWithheldAuthority).toBe(
            TransferFeeWithheldAuthority.Partner
        )
        expect(configState!.migratedTransferFeeAuthorityOption).toBe(
            MigratedTransferFeeAuthorityOption.Immutable
        )
        expect(configState!.migratedCompoundingFeeBps).toBe(0)
    })
})

describe('Locked Liquidity Validation Tests', () => {
    describe('getVestingLockedLiquidityBpsAtNSeconds', () => {
        test('10% vesting with cliff > SECONDS_PER_DAY should return 999 BPS at day 1', () => {
            const vestingInfo = {
                vestingPercentage: 10,
                bpsPerPeriod: 10,
                numberOfPeriods: 100,
                cliffDurationFromMigrationTime: SECONDS_PER_DAY + 1, // 86401
                frequency: 1000,
            }

            const lockedBps = getVestingLockedLiquidityBpsAtNSeconds(
                vestingInfo,
                SECONDS_PER_DAY
            )

            // Due to u128::MAX floor division, 10% becomes 999 BPS instead of 1000
            expect(lockedBps).toBe(999)
            expect(lockedBps).toBeLessThan(MIN_LOCKED_LIQUIDITY_BPS)
        })

        test('11% vesting should return 1099 BPS at day 1', () => {
            const vestingInfo = {
                vestingPercentage: 11,
                bpsPerPeriod: 1,
                numberOfPeriods: 10000,
                cliffDurationFromMigrationTime: SECONDS_PER_DAY,
                frequency: 10,
            }

            const lockedBps = getVestingLockedLiquidityBpsAtNSeconds(
                vestingInfo,
                SECONDS_PER_DAY
            )

            expect(lockedBps).toBe(1099)
            expect(lockedBps).toBeGreaterThanOrEqual(MIN_LOCKED_LIQUIDITY_BPS)
        })

        test('zero vesting should return 0 BPS', () => {
            const vestingInfo = {
                vestingPercentage: 0,
                bpsPerPeriod: 0,
                numberOfPeriods: 0,
                cliffDurationFromMigrationTime: 0,
                frequency: 0,
            }

            const lockedBps = getVestingLockedLiquidityBpsAtNSeconds(
                vestingInfo,
                SECONDS_PER_DAY
            )

            expect(lockedBps).toBe(0)
        })

        test('undefined vesting should return 0 BPS', () => {
            const lockedBps = getVestingLockedLiquidityBpsAtNSeconds(
                undefined,
                SECONDS_PER_DAY
            )

            expect(lockedBps).toBe(0)
        })
    })

    describe('calculateLockedLiquidityBpsAtTime', () => {
        test('10% vesting only should return 999 BPS (fails validation)', () => {
            const vestingInfo = {
                vestingPercentage: 10,
                bpsPerPeriod: 10,
                numberOfPeriods: 100,
                cliffDurationFromMigrationTime: SECONDS_PER_DAY + 1,
                frequency: 1000,
            }

            const totalLockedBps = calculateLockedLiquidityBpsAtTime(
                0, // partner permanent locked
                0, // creator permanent locked
                vestingInfo,
                undefined,
                SECONDS_PER_DAY
            )

            expect(totalLockedBps).toBe(999)
            expect(totalLockedBps).toBeLessThan(MIN_LOCKED_LIQUIDITY_BPS)
        })

        test('10% vesting + 1% permanent locked should return 1099 BPS (passes validation)', () => {
            const vestingInfo = {
                vestingPercentage: 10,
                bpsPerPeriod: 10,
                numberOfPeriods: 100,
                cliffDurationFromMigrationTime: SECONDS_PER_DAY + 1,
                frequency: 1000,
            }

            const totalLockedBps = calculateLockedLiquidityBpsAtTime(
                1, // partner permanent locked 1%
                0, // creator permanent locked
                vestingInfo,
                undefined,
                SECONDS_PER_DAY
            )

            // 999 (vesting) + 100 (1% permanent) = 1099
            expect(totalLockedBps).toBe(1099)
            expect(totalLockedBps).toBeGreaterThanOrEqual(
                MIN_LOCKED_LIQUIDITY_BPS
            )
        })

        test('11% vesting should return 1099 BPS (passes validation)', () => {
            const vestingInfo = {
                vestingPercentage: 11,
                bpsPerPeriod: 1,
                numberOfPeriods: 10000,
                cliffDurationFromMigrationTime: SECONDS_PER_DAY,
                frequency: 10,
            }

            const totalLockedBps = calculateLockedLiquidityBpsAtTime(
                0, // partner permanent locked
                0, // creator permanent locked
                vestingInfo,
                undefined,
                SECONDS_PER_DAY
            )

            expect(totalLockedBps).toBe(1099)
            expect(totalLockedBps).toBeGreaterThanOrEqual(
                MIN_LOCKED_LIQUIDITY_BPS
            )
        })

        test('100% permanent locked should return 10000 BPS', () => {
            const totalLockedBps = calculateLockedLiquidityBpsAtTime(
                100, // partner permanent locked 100%
                0, // creator permanent locked
                undefined,
                undefined,
                SECONDS_PER_DAY
            )

            expect(totalLockedBps).toBe(10000)
        })

        test('50% partner + 50% creator permanent locked should return 10000 BPS', () => {
            const totalLockedBps = calculateLockedLiquidityBpsAtTime(
                50, // partner permanent locked 50%
                50, // creator permanent locked 50%
                undefined,
                undefined,
                SECONDS_PER_DAY
            )

            expect(totalLockedBps).toBe(10000)
        })
    })

    describe('validateConfigParameters validation', () => {
        const migratedLiquidityLockedAtDayOne = (
            vestingPercentage: number,
            vesting: { bpsPerPeriod: number; numberOfPeriods: number }
        ) =>
            buildCurve({
                ...curveBaseParams({
                    migration: {
                        migrationOption: MigrationOption.MET_DAMM_V2,
                        migrationFeeOption: MigrationFeeOption.Customizable,
                        migrationFee: {
                            feePercentage: 0,
                            creatorFeePercentage: 0,
                        },
                        migratedPoolFee: {
                            collectFeeMode: MigratedCollectFeeMode.QuoteToken,
                            dynamicFee: DammV2DynamicFeeMode.Enabled,
                            poolFeeBps: 120,
                        },
                    },
                    liquidityDistribution: {
                        partnerLiquidityPercentage: 100 - vestingPercentage,
                        partnerPermanentLockedLiquidityPercentage: 0,
                        partnerLiquidityVestingInfoParams: {
                            vestingPercentage,
                            ...vesting,
                            cliffDurationFromMigrationTime: SECONDS_PER_DAY + 1,
                            totalDuration: 100000,
                        },
                        creatorLiquidityPercentage: 0,
                        creatorPermanentLockedLiquidityPercentage: 0,
                    },
                }),
                percentageSupplyOnMigration: 25,
                migrationQuoteThreshold: 1,
            })

        const lockedBpsAtDayOne = (curveConfig: ConfigParameters) =>
            calculateLockedLiquidityBpsAtTime(
                curveConfig.partnerPermanentLockedLiquidityPercentage,
                curveConfig.creatorPermanentLockedLiquidityPercentage,
                curveConfig.partnerLiquidityVestingInfo,
                curveConfig.creatorLiquidityVestingInfo,
                SECONDS_PER_DAY
            )

        const validate = (curveConfig: ConfigParameters) =>
            validateConfigParameters({
                ...curveConfig,
                leftoverReceiver,
            })

        test('rejects 10% vesting, which locks 999 bps at day 1', () => {
            const curveConfig = migratedLiquidityLockedAtDayOne(10, {
                bpsPerPeriod: 10,
                numberOfPeriods: 100,
            })

            expect(lockedBpsAtDayOne(curveConfig)).toBe(999)
            expect(() => validate(curveConfig)).toThrow(
                'At least 1000 bps of migrated liquidity must be locked at day 1, got 999 bps'
            )
        })

        test('accepts 11% vesting, which locks 1099 bps at day 1', () => {
            const curveConfig = migratedLiquidityLockedAtDayOne(11, {
                bpsPerPeriod: 1,
                numberOfPeriods: 10000,
            })

            expect(lockedBpsAtDayOne(curveConfig)).toBe(1099)
            expect(() => validate(curveConfig)).not.toThrow()
        })
    })
})
