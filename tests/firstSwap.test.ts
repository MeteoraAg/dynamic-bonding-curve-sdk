import {
    address,
    generateKeyPairSigner,
    type Address,
    type Instruction,
    type KeyPairSigner,
} from '@solana/kit'
import type { LiteSVM } from 'litesvm'
import { test, describe, beforeEach, expect } from 'vitest'
import { fundSol } from './utils/common'
import { createSvmRpc } from './utils/rpc'
import { createNativeMint } from './utils/token'
import { initializeSVM, sendTransaction } from './utils/svm'
import {
    ActivationType,
    BaseFeeMode,
    buildCurveWithCustomSqrtPrices,
    CollectFeeMode,
    ConfigParameters,
    createSqrtPrices,
    DammV2BaseFeeMode,
    DammV2DynamicFeeMode,
    deriveDbcPoolAddress,
    DYNAMIC_BONDING_CURVE_PROGRAM_ID,
    DynamicBondingCurveClient,
    FEE_DENOMINATOR,
    MigratedCollectFeeMode,
    MigrationFeeOption,
    MigrationOption,
    NATIVE_MINT,
    TokenDecimal,
    TokenType,
    TokenAuthorityOption,
} from '../src'
import { bpsToFeeNumerator } from '../src/helpers'

const SYSVAR_INSTRUCTIONS_ADDRESS = address(
    'Sysvar1nstructions1111111111111111111111111'
)

const absDiff = (a: bigint, b: bigint) => (a > b ? a - b : b - a)

describe('First Swap Tests', { timeout: 60000 }, () => {
    let svm: LiteSVM
    let partner: KeyPairSigner
    let user: KeyPairSigner
    let poolCreator: KeyPairSigner
    let dbcClient: DynamicBondingCurveClient
    let config: KeyPairSigner
    let pool: Address
    let baseMint: KeyPairSigner
    let curveConfig: ConfigParameters
    let cliffFeeNumerator: bigint
    let endFeeNumerator: bigint

    beforeEach(async () => {
        svm = initializeSVM()
        createNativeMint(svm)
        partner = await generateKeyPairSigner()
        user = await generateKeyPairSigner()
        poolCreator = await generateKeyPairSigner()
        config = await generateKeyPairSigner()
        baseMint = await generateKeyPairSigner()

        for (const account of [partner, user, poolCreator]) {
            fundSol(svm, account.address)
        }

        dbcClient = new DynamicBondingCurveClient(createSvmRpc(svm))

        const startingFeeBps = 9000
        const endingFeeBps = 120
        const numberOfPeriod = 60
        const totalDuration = 60

        cliffFeeNumerator = bpsToFeeNumerator(startingFeeBps)
        endFeeNumerator = bpsToFeeNumerator(endingFeeBps)

        // sqrtPrices array for each curve segment checkpoint
        const customPrices = [0.000000001, 0.00000000105, 0.000000002, 0.000001]
        const tokenBaseDecimal = TokenDecimal.SIX
        const tokenQuoteDecimal = TokenDecimal.NINE
        const sqrtPrices = createSqrtPrices(
            customPrices,
            tokenBaseDecimal,
            tokenQuoteDecimal
        )

        // custom liquidity weights for custom segments
        const liquidityWeights = [2, 1, 1]

        curveConfig = buildCurveWithCustomSqrtPrices({
            token: {
                tokenType: TokenType.SPLToken,
                tokenBaseDecimal: tokenBaseDecimal,
                tokenQuoteDecimal: tokenQuoteDecimal,
                tokenAuthorityOption:
                    TokenAuthorityOption.PartnerUpdateAuthority,
                totalTokenSupply: 1_000_000_000,
                leftover: 1000,
            },
            fee: {
                baseFeeParams: {
                    baseFeeMode: BaseFeeMode.FeeSchedulerLinear,
                    feeSchedulerParam: {
                        startingFeeBps,
                        endingFeeBps,
                        numberOfPeriod,
                        totalDuration,
                    },
                },
                dynamicFeeEnabled: false,
                collectFeeMode: CollectFeeMode.QuoteToken,
                creatorTradingFeePercentage: 0,
                poolCreationFee: 0,
                enableFirstSwapWithMinFee: true,
            },
            migration: {
                migrationOption: MigrationOption.MET_DAMM_V2,
                migrationFeeOption: MigrationFeeOption.Customizable,
                migrationFee: {
                    feePercentage: 10,
                    creatorFeePercentage: 50,
                },
                migratedPoolFee: {
                    collectFeeMode: MigratedCollectFeeMode.QuoteToken,
                    dynamicFee: DammV2DynamicFeeMode.Enabled,
                    poolFeeBps: 120,
                    baseFeeMode: DammV2BaseFeeMode.FeeTimeSchedulerLinear,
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
            sqrtPrices,
            liquidityWeights,
        })

        const { instructions } = await dbcClient.partner.createConfig({
            config,
            feeClaimer: partner.address,
            leftoverReceiver: partner.address,
            payer: partner,
            quoteMint: NATIVE_MINT,
            ...curveConfig,
        })

        await sendTransaction(svm, instructions, partner)

        pool = await deriveDbcPoolAddress(
            NATIVE_MINT,
            baseMint.address,
            config.address
        )
    })

    test('should charge min fee when using SDK createPoolWithFirstBuy (bundled tx)', async () => {
        const amountIn = 1_000_000_000n // 1 SOL

        const { instructions } = await dbcClient.creator.createPoolWithFirstBuy(
            {
                createPoolParam: {
                    baseMint,
                    config: config.address,
                    name: 'TEST',
                    symbol: 'TEST',
                    uri: 'https://ipfs.io/ipfs/QmdcU6CRSNr6qYmyQAGjvFyZajEs9W1GH51rddCFw7S6p2',
                    payer: poolCreator,
                    poolCreator,
                },
                firstBuyParam: {
                    buyer: poolCreator,
                    buyAmount: amountIn,
                    minimumAmountOut: 0n,
                    referralTokenAccount: null,
                },
            }
        )

        await sendTransaction(svm, instructions, poolCreator)

        const virtualPool = await dbcClient.state.getPool(pool)
        expect(virtualPool).not.toBeNull()

        const totalTradingFee =
            virtualPool!.poolState.metrics.totalProtocolQuoteFee +
            virtualPool!.poolState.metrics.totalTradingQuoteFee

        const expectedFee =
            (amountIn * endFeeNumerator) / BigInt(FEE_DENOMINATOR)

        // verify the fee charged is close to the expected min fee
        const feeDiff = absDiff(totalTradingFee, expectedFee)
        expect(feeDiff <= 1n).toBe(true)
    })

    test('should charge cliff fee for separate swap transaction using SDK swap()', async () => {
        const { instructions: createPoolInstructions } =
            await dbcClient.creator.createPool({
                baseMint,
                config: config.address,
                name: 'TEST',
                symbol: 'TEST',
                uri: 'https://ipfs.io/ipfs/QmdcU6CRSNr6qYmyQAGjvFyZajEs9W1GH51rddCFw7S6p2',
                payer: poolCreator,
                poolCreator,
            })

        await sendTransaction(svm, createPoolInstructions, poolCreator)

        const poolStateAfterCreate = await dbcClient.state.getPool(pool)
        expect(poolStateAfterCreate).not.toBeNull()

        const amountIn = 1_000_000_000n

        const { instructions: swapInstructions } = await dbcClient.pool.swap({
            amountIn,
            minimumAmountOut: 0n,
            swapBaseForQuote: false,
            owner: user,
            pool,
            referralTokenAccount: null,
            payer: user,
        })

        await sendTransaction(svm, swapInstructions, user)

        const virtualPoolAfterSwap = await dbcClient.state.getPool(pool)
        expect(virtualPoolAfterSwap).not.toBeNull()

        const expectedFee =
            (amountIn * cliffFeeNumerator) / BigInt(FEE_DENOMINATOR)

        const totalTradingFee =
            virtualPoolAfterSwap!.poolState.metrics.totalProtocolQuoteFee +
            virtualPoolAfterSwap!.poolState.metrics.totalTradingQuoteFee

        // verify the fee charged is close to the expected cliff fee (in this case, the fee should be at most the cliff fee and at least 95% of it)
        expect(totalTradingFee <= expectedFee).toBe(true)
        expect(totalTradingFee >= (expectedFee * 95n) / 100n).toBe(true)
    })

    test('should charge cliff fee when swap bundled WITHOUT SYSVAR', async () => {
        const amountIn = 1_000_000_000n

        const createPoolParam = {
            baseMint,
            config: config.address,
            name: 'TEST',
            symbol: 'TEST',
            uri: 'https://ipfs.io/ipfs/QmdcU6CRSNr6qYmyQAGjvFyZajEs9W1GH51rddCFw7S6p2',
            payer: poolCreator,
            poolCreator,
        }

        const createPoolWithFirstBuyTx =
            await dbcClient.creator.createPoolWithFirstBuy({
                createPoolParam,
                firstBuyParam: {
                    buyer: poolCreator,
                    buyAmount: amountIn,
                    minimumAmountOut: 0n,
                    referralTokenAccount: null,
                },
            })

        const createOnlyPoolTx =
            await dbcClient.creator.createPool(createPoolParam)
        const createPoolIxCount = createOnlyPoolTx.instructions.length
        const createPoolIxs = createPoolWithFirstBuyTx.instructions.slice(
            0,
            createPoolIxCount
        )
        const swapIxs =
            createPoolWithFirstBuyTx.instructions.slice(createPoolIxCount)

        const swapIxWithoutSysvar = swapIxs.map((ix) => {
            // remove SYSVAR_INSTRUCTIONS_ADDRESS from accounts if present
            const filteredAccounts = ix.accounts?.filter(
                (account) => account.address !== SYSVAR_INSTRUCTIONS_ADDRESS
            )
            return {
                ...ix,
                accounts: filteredAccounts,
            }
        })

        // combine into single transaction without SYSVAR on swap instructions
        await sendTransaction(
            svm,
            [...createPoolIxs, ...swapIxWithoutSysvar],
            poolCreator
        )

        const virtualPool = await dbcClient.state.getPool(pool)
        expect(virtualPool).not.toBeNull()

        // calculate expected fee (cliff fee since no SYSVAR)
        const expectedFee =
            (amountIn * cliffFeeNumerator) / BigInt(FEE_DENOMINATOR)

        const totalTradingFee =
            virtualPool!.poolState.metrics.totalProtocolQuoteFee +
            virtualPool!.poolState.metrics.totalTradingQuoteFee

        // verify the fee charged is close to the expected cliff fee
        const feeDiff = absDiff(totalTradingFee, expectedFee)
        expect(feeDiff <= 1n).toBe(true)
    })

    test('second swap after bundled first swap should charge cliff fee', async () => {
        const amountIn = 1_000_000_000n

        const { instructions } = await dbcClient.creator.createPoolWithFirstBuy(
            {
                createPoolParam: {
                    baseMint,
                    config: config.address,
                    name: 'TEST',
                    symbol: 'TEST',
                    uri: 'https://ipfs.io/ipfs/QmdcU6CRSNr6qYmyQAGjvFyZajEs9W1GH51rddCFw7S6p2',
                    payer: poolCreator,
                    poolCreator,
                },
                firstBuyParam: {
                    buyer: poolCreator,
                    buyAmount: amountIn,
                    minimumAmountOut: 0n,
                    referralTokenAccount: null,
                },
            }
        )

        await sendTransaction(svm, instructions, poolCreator)

        const virtualPoolAfterFirst = await dbcClient.state.getPool(pool)
        expect(virtualPoolAfterFirst).not.toBeNull()

        const firstSwapFee =
            virtualPoolAfterFirst!.poolState.metrics.totalProtocolQuoteFee +
            virtualPoolAfterFirst!.poolState.metrics.totalTradingQuoteFee
        const expectedFirstFee =
            (amountIn * endFeeNumerator) / BigInt(FEE_DENOMINATOR)

        const { instructions: secondSwapInstructions } =
            await dbcClient.pool.swap({
                amountIn,
                minimumAmountOut: 0n,
                swapBaseForQuote: false,
                owner: user,
                pool,
                referralTokenAccount: null,
                payer: user,
            })

        await sendTransaction(svm, secondSwapInstructions, user)

        const virtualPoolAfterSecond = await dbcClient.state.getPool(pool)
        expect(virtualPoolAfterSecond).not.toBeNull()

        const totalFeeAfterSecond =
            virtualPoolAfterSecond!.poolState.metrics.totalProtocolQuoteFee +
            virtualPoolAfterSecond!.poolState.metrics.totalTradingQuoteFee
        const secondSwapFee = totalFeeAfterSecond - firstSwapFee
        const expectedSecondFee =
            (amountIn * cliffFeeNumerator) / BigInt(FEE_DENOMINATOR)

        // verify first swap charged min fee
        const firstFeeDiff = absDiff(firstSwapFee, expectedFirstFee)
        expect(firstFeeDiff <= 1n).toBe(true)

        // verify second swap charged a fee close to cliff fee (may be slightly lower due to fee decay over time)
        expect(secondSwapFee <= expectedSecondFee).toBe(true)
        expect(secondSwapFee >= (expectedSecondFee * 95n) / 100n).toBe(true)

        // Verify second swap fee is significantly higher than min fee (proving it's not using min fee)
        expect(secondSwapFee > expectedFirstFee * 10n).toBe(true)
    })

    test('omits the instructions sysvar when the config does not enable the min fee first swap', async () => {
        const plainConfig = await generateKeyPairSigner()
        const { instructions: createConfigInstructions } =
            await dbcClient.partner.createConfig({
                config: plainConfig,
                feeClaimer: partner.address,
                leftoverReceiver: partner.address,
                payer: partner,
                quoteMint: NATIVE_MINT,
                ...curveConfig,
                enableFirstSwapWithMinFee: false,
            })
        await sendTransaction(svm, createConfigInstructions, partner)

        const newBaseMint = await generateKeyPairSigner()
        const tx = await dbcClient.creator.createPoolWithFirstBuy({
            createPoolParam: {
                baseMint: newBaseMint,
                config: plainConfig.address,
                name: 'TEST',
                symbol: 'TEST',
                uri: 'https://ipfs.io/ipfs/QmdcU6CRSNr6qYmyQAGjvFyZajEs9W1GH51rddCFw7S6p2',
                payer: poolCreator,
                poolCreator,
            },
            firstBuyParam: {
                buyer: poolCreator,
                buyAmount: 1_000_000_000n,
                minimumAmountOut: 0n,
                referralTokenAccount: null,
            },
        })

        const usesSysvar = tx.instructions.some((ix) =>
            ix.accounts?.some(
                (account) => account.address === SYSVAR_INSTRUCTIONS_ADDRESS
            )
        )
        expect(usesSysvar).toBe(false)
    })

    test('SDK createConfigAndPoolWithFirstBuy integration', async () => {
        const newConfig = await generateKeyPairSigner()
        const newBaseMint = await generateKeyPairSigner()
        const amountIn = 1_000_000_000n

        const newPool = await deriveDbcPoolAddress(
            NATIVE_MINT,
            newBaseMint.address,
            newConfig.address
        )

        const { createConfigInstructions, createPoolWithFirstBuyInstructions } =
            await dbcClient.partner.createConfigAndPoolWithFirstBuy({
                config: newConfig,
                feeClaimer: partner.address,
                leftoverReceiver: partner.address,
                payer: poolCreator,
                quoteMint: NATIVE_MINT,
                ...curveConfig,
                preCreatePoolParam: {
                    baseMint: newBaseMint,
                    name: 'TEST',
                    symbol: 'TEST',
                    uri: 'https://ipfs.io/ipfs/QmdcU6CRSNr6qYmyQAGjvFyZajEs9W1GH51rddCFw7S6p2',
                    poolCreator,
                },
                firstBuyParam: {
                    buyer: poolCreator,
                    buyAmount: amountIn,
                    minimumAmountOut: 0n,
                    referralTokenAccount: null,
                },
            })

        const dbcInstructions = (instructions: readonly Instruction[]) =>
            instructions.filter(
                (ix) => ix.programAddress === DYNAMIC_BONDING_CURVE_PROGRAM_ID
            )
        expect(dbcInstructions(createConfigInstructions)).toHaveLength(1)
        // initialize pool and the first buy
        expect(
            dbcInstructions(createPoolWithFirstBuyInstructions)
        ).toHaveLength(2)

        await sendTransaction(svm, createConfigInstructions, poolCreator)

        await sendTransaction(
            svm,
            createPoolWithFirstBuyInstructions,
            poolCreator
        )

        // verify pool was created
        const virtualPool = await dbcClient.state.getPool(newPool)
        expect(virtualPool).not.toBeNull()

        const totalTradingFee =
            virtualPool!.poolState.metrics.totalProtocolQuoteFee +
            virtualPool!.poolState.metrics.totalTradingQuoteFee

        // calculate expected fee (end/min fee for bundled swap)
        const expectedFee =
            (amountIn * endFeeNumerator) / BigInt(FEE_DENOMINATOR)

        // verify the fee charged is close to the expected min fee
        const feeDiff = absDiff(totalTradingFee, expectedFee)
        expect(feeDiff <= 1n).toBe(true)
    })
})
