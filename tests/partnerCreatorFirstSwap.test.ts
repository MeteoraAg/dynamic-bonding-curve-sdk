import {
    generateKeyPairSigner,
    type Address,
    type Instruction,
    type KeyPairSigner,
} from '@solana/kit'
import {
    getCreateAssociatedTokenIdempotentInstruction,
    TOKEN_PROGRAM_ADDRESS,
} from '@solana-program/token-2022'
import type { LiteSVM } from 'litesvm'
import { test, describe, beforeEach, expect } from 'vitest'
import { fundSol } from './utils/common'
import { createSvmRpc } from './utils/rpc'
import { initializeSVM, sendTransaction } from './utils/svm'
import { associatedTokenAddress, createNativeMint } from './utils/token'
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
    MigratedCollectFeeMode,
    MigrationFeeOption,
    MigrationOption,
    NATIVE_MINT,
    TokenDecimal,
    TokenType,
    TokenAuthorityOption,
    type VirtualPool,
} from '../src'

describe('Partner Creator First Swap Tests', { timeout: 60000 }, () => {
    let svm: LiteSVM
    let partner: KeyPairSigner
    let creator: KeyPairSigner
    let poolCreator: KeyPairSigner
    let dbcClient: DynamicBondingCurveClient
    let config: KeyPairSigner
    let pool: Address
    let baseMint: KeyPairSigner
    let curveConfig: ConfigParameters

    beforeEach(async () => {
        svm = initializeSVM()
        createNativeMint(svm)
        partner = await generateKeyPairSigner()
        creator = await generateKeyPairSigner()
        poolCreator = await generateKeyPairSigner()
        config = await generateKeyPairSigner()
        baseMint = await generateKeyPairSigner()

        for (const account of [partner, creator, poolCreator]) {
            fundSol(svm, account.address)
        }

        dbcClient = new DynamicBondingCurveClient(createSvmRpc(svm))

        const startingFeeBps = 9000
        const endingFeeBps = 120
        const numberOfPeriod = 60
        const totalDuration = 60

        const customPrices = [0.000000001, 0.00000000105, 0.000000002, 0.000001]
        const tokenBaseDecimal = TokenDecimal.SIX
        const tokenQuoteDecimal = TokenDecimal.NINE
        const sqrtPrices = createSqrtPrices(
            customPrices,
            tokenBaseDecimal,
            tokenQuoteDecimal
        )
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

        const { instructions: createConfigInstructions } =
            await dbcClient.partner.createConfig({
                config,
                feeClaimer: partner.address,
                leftoverReceiver: partner.address,
                payer: partner,
                quoteMint: NATIVE_MINT,
                ...curveConfig,
            })
        await sendTransaction(svm, createConfigInstructions, partner)

        pool = await deriveDbcPoolAddress(
            NATIVE_MINT,
            baseMint.address,
            config.address
        )
    })

    const dbcInstructions = (instructions: Instruction[]) =>
        instructions.filter(
            (ix) => ix.programAddress === DYNAMIC_BONDING_CURVE_PROGRAM_ID
        )

    const totalTradingFee = (virtualPool: VirtualPool) =>
        virtualPool.poolState.metrics.totalProtocolQuoteFee +
        virtualPool.poolState.metrics.totalTradingQuoteFee

    /** The fee of a buy that is the pool's first swap, bundled with initialize_pool. */
    const firstSwapMinFee = (amountIn: bigint) => {
        const quote = dbcClient.pool.getQuoteFromInputAmount({
            config: curveConfig,
            swapBaseForQuote: false,
            amountIn,
            eligibleForFirstSwapWithMinFee: true,
        })
        return quote.tradingFee + quote.protocolFee
    }

    test('bundles createPool + partnerBuy + creatorBuy into one transaction', async () => {
        const partnerAmountIn = 1_000_000_000n
        const creatorAmountIn = 500_000_000n

        const createPoolParam = {
            baseMint,
            config: config.address,
            name: 'TEST',
            symbol: 'TEST',
            uri: 'https://ipfs.io/ipfs/QmdcU6CRSNr6qYmyQAGjvFyZajEs9W1GH51rddCFw7S6p2',
            payer: poolCreator,
            poolCreator,
        }

        const { instructions: createOnlyPoolInstructions } =
            await dbcClient.creator.createPool(createPoolParam)
        const { instructions: bundledInstructions } =
            await dbcClient.creator.createPoolWithPartnerAndCreatorFirstBuy({
                createPoolParam,
                partnerFirstBuyParam: {
                    partner,
                    receiver: partner.address,
                    buyAmount: partnerAmountIn,
                    minimumAmountOut: 0n,
                    referralTokenAccount: null,
                },
                creatorFirstBuyParam: {
                    creator: partner,
                    receiver: partner.address,
                    buyAmount: creatorAmountIn,
                    minimumAmountOut: 0n,
                    referralTokenAccount: null,
                },
            })

        expect(dbcInstructions(createOnlyPoolInstructions)).toHaveLength(1)
        // initialize pool, partner buy and creator buy
        expect(dbcInstructions(bundledInstructions)).toHaveLength(3)

        await sendTransaction(svm, bundledInstructions, poolCreator)

        const virtualPool = await dbcClient.state.getPool(pool)
        const partnerMinFee = firstSwapMinFee(partnerAmountIn)
        const creatorMinFee = firstSwapMinFee(creatorAmountIn)
        expect(
            totalTradingFee(virtualPool!) > partnerMinFee + creatorMinFee
        ).toBe(true)
    })

    test('both first buys succeed when partner and creator share an existing wSOL account', async () => {
        const wsolAccount = await associatedTokenAddress(
            NATIVE_MINT,
            partner.address
        )
        await sendTransaction(
            svm,
            [
                getCreateAssociatedTokenIdempotentInstruction({
                    payer: partner,
                    ata: wsolAccount,
                    owner: partner.address,
                    mint: NATIVE_MINT,
                    tokenProgram: TOKEN_PROGRAM_ADDRESS,
                }),
            ],
            partner
        )

        const { instructions: bundledInstructions } =
            await dbcClient.creator.createPoolWithPartnerAndCreatorFirstBuy({
                createPoolParam: {
                    baseMint,
                    config: config.address,
                    name: 'TEST',
                    symbol: 'TEST',
                    uri: 'https://ipfs.io/ipfs/QmdcU6CRSNr6qYmyQAGjvFyZajEs9W1GH51rddCFw7S6p2',
                    payer: poolCreator,
                    poolCreator,
                },
                partnerFirstBuyParam: {
                    partner,
                    receiver: partner.address,
                    buyAmount: 1_000_000_000n,
                    minimumAmountOut: 0n,
                    referralTokenAccount: null,
                },
                creatorFirstBuyParam: {
                    creator: partner,
                    receiver: partner.address,
                    buyAmount: 500_000_000n,
                    minimumAmountOut: 0n,
                    referralTokenAccount: null,
                },
            })

        await sendTransaction(svm, bundledInstructions, poolCreator)

        expect(svm.getAccount(wsolAccount).exists).toBe(false)
        const virtualPool = await dbcClient.state.getPool(pool)
        expect(virtualPool!.poolState.quoteReserve > 0n).toBe(true)
    })

    test('bundles createPool + partnerBuy only when creator buy is omitted', async () => {
        const partnerAmountIn = 1_000_000_000n

        const createPoolParam = {
            baseMint,
            config: config.address,
            name: 'TEST',
            symbol: 'TEST',
            uri: 'https://ipfs.io/ipfs/QmdcU6CRSNr6qYmyQAGjvFyZajEs9W1GH51rddCFw7S6p2',
            payer: poolCreator,
            poolCreator,
        }

        const { instructions: createOnlyPoolInstructions } =
            await dbcClient.creator.createPool(createPoolParam)
        const { instructions: bundledInstructions } =
            await dbcClient.creator.createPoolWithPartnerAndCreatorFirstBuy({
                createPoolParam,
                partnerFirstBuyParam: {
                    partner,
                    receiver: partner.address,
                    buyAmount: partnerAmountIn,
                    minimumAmountOut: 0n,
                    referralTokenAccount: null,
                },
            })

        expect(dbcInstructions(createOnlyPoolInstructions)).toHaveLength(1)
        // initialize pool and the partner buy
        expect(dbcInstructions(bundledInstructions)).toHaveLength(2)

        await sendTransaction(svm, bundledInstructions, poolCreator)

        const virtualPool = await dbcClient.state.getPool(pool)
        expect(totalTradingFee(virtualPool!)).toBe(
            firstSwapMinFee(partnerAmountIn)
        )
    })
})
