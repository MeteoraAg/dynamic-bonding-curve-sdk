import { generateKeyPairSigner, type KeyPairSigner } from '@solana/kit'
import type { LiteSVM } from 'litesvm'
import { test, describe, beforeEach, expect } from 'vitest'
import { buildTestCurveConfig, fundSol } from './utils/common'
import { createSvmRpc } from './utils/rpc'
import { initializeSVM, sendTransaction } from './utils/svm'
import { createNativeMint } from './utils/token'
import {
    ActivationType,
    ConfigParameters,
    deriveDbcPoolAddress,
    DynamicBondingCurveClient,
    getCurrentPoint,
    NATIVE_MINT,
    Swap2Params,
    SwapMode,
} from '../src'

describe('swapQuote', { timeout: 60000 }, () => {
    let svm: LiteSVM
    let partner: KeyPairSigner
    let user: KeyPairSigner
    let poolCreator: KeyPairSigner
    let dbcClient: DynamicBondingCurveClient
    let config: KeyPairSigner
    let baseMint: KeyPairSigner
    let curveConfig: ConfigParameters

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

        curveConfig = buildTestCurveConfig()

        // create config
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

        // create pool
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
    })

    test('swapQuote returns an exact-in quote for the buy direction', async () => {
        const pool = await deriveDbcPoolAddress(
            NATIVE_MINT,
            baseMint.address,
            config.address
        )
        const virtualPool = await dbcClient.state.getPool(pool)
        const poolConfigState = await dbcClient.state.getPoolConfig(
            config.address
        )
        expect(virtualPool).not.toBeNull()
        expect(poolConfigState).not.toBeNull()

        const currentPoint = await getCurrentPoint(
            createSvmRpc(svm),
            ActivationType.Timestamp
        )

        const quote = dbcClient.pool.swapQuote({
            virtualPool: virtualPool!,
            config: poolConfigState!,
            swapBaseForQuote: false,
            amountIn: 1_000_000_000n,
            slippageBps: 50,
            hasReferral: false,
            currentPoint,
            eligibleForFirstSwapWithMinFee: false,
        })

        expect(quote.outputAmount > 0n).toBe(true)
        expect(quote.minimumAmountOut <= quote.outputAmount).toBe(true)
    })

    test('swapQuote2 supports ExactIn, PartialFill, and ExactOut modes', async () => {
        const pool = await deriveDbcPoolAddress(
            NATIVE_MINT,
            baseMint.address,
            config.address
        )
        const virtualPool = await dbcClient.state.getPool(pool)
        const poolConfigState = await dbcClient.state.getPoolConfig(
            config.address
        )
        expect(virtualPool).not.toBeNull()
        expect(poolConfigState).not.toBeNull()

        const currentPoint = await getCurrentPoint(
            createSvmRpc(svm),
            ActivationType.Timestamp
        )

        const exactInQuote = dbcClient.pool.swapQuote2({
            virtualPool: virtualPool!,
            config: poolConfigState!,
            swapBaseForQuote: false,
            swapMode: SwapMode.ExactIn,
            amountIn: 1_000_000_000n,
            slippageBps: 50,
            hasReferral: false,
            currentPoint,
            eligibleForFirstSwapWithMinFee: false,
        })
        expect(exactInQuote.outputAmount > 0n).toBe(true)

        const partialFillQuote = dbcClient.pool.swapQuote2({
            virtualPool: virtualPool!,
            config: poolConfigState!,
            swapBaseForQuote: false,
            swapMode: SwapMode.PartialFill,
            amountIn: 1_000_000_000n,
            slippageBps: 50,
            hasReferral: false,
            currentPoint,
            eligibleForFirstSwapWithMinFee: false,
        })
        expect(partialFillQuote.outputAmount > 0n).toBe(true)

        const exactOutQuote = dbcClient.pool.swapQuote2({
            virtualPool: virtualPool!,
            config: poolConfigState!,
            swapBaseForQuote: false,
            swapMode: SwapMode.ExactOut,
            amountOut: 1_000_000n,
            slippageBps: 50,
            hasReferral: false,
            currentPoint,
            eligibleForFirstSwapWithMinFee: false,
        })
        expect(exactOutQuote.maximumAmountIn! > 0n).toBe(true)
    })

    test('swapQuote2 results feed swap2 params and default the optional flags', async () => {
        const pool = await deriveDbcPoolAddress(
            NATIVE_MINT,
            baseMint.address,
            config.address
        )
        const virtualPool = await dbcClient.state.getPool(pool)
        const poolConfigState = await dbcClient.state.getPoolConfig(
            config.address
        )
        const currentPoint = await getCurrentPoint(
            createSvmRpc(svm),
            ActivationType.Timestamp
        )
        const quoteParams = {
            virtualPool: virtualPool!,
            config: poolConfigState!,
            swapBaseForQuote: false,
            slippageBps: 50,
            currentPoint,
        }

        const exactIn = dbcClient.pool.swapQuote2({
            ...quoteParams,
            swapMode: SwapMode.ExactIn,
            amountIn: 1_000_000_000n,
        })
        const exactInParams: Swap2Params = {
            owner: user,
            pool,
            swapBaseForQuote: false,
            referralTokenAccount: null,
            swapMode: SwapMode.ExactIn,
            amountIn: 1_000_000_000n,
            minimumAmountOut: exactIn.minimumAmountOut,
        }
        expect(exactInParams.minimumAmountOut <= exactIn.outputAmount).toBe(
            true
        )

        const exactOut = dbcClient.pool.swapQuote2({
            ...quoteParams,
            swapMode: SwapMode.ExactOut,
            amountOut: 1_000_000n,
        })
        const exactOutParams: Swap2Params = {
            owner: user,
            pool,
            swapBaseForQuote: false,
            referralTokenAccount: null,
            swapMode: SwapMode.ExactOut,
            amountOut: 1_000_000n,
            maximumAmountIn: exactOut.maximumAmountIn,
        }
        expect(exactOutParams.maximumAmountIn > 0n).toBe(true)
    })

    test('getQuoteFromInputAmount matches swapQuote2 at launch', async () => {
        const pool = await deriveDbcPoolAddress(
            NATIVE_MINT,
            baseMint.address,
            config.address
        )
        const virtualPool = await dbcClient.state.getPool(pool)
        const poolConfigState = await dbcClient.state.getPoolConfig(
            config.address
        )
        expect(virtualPool).not.toBeNull()
        expect(poolConfigState).not.toBeNull()

        const amountIn = 1_000_000_000n

        const expected = dbcClient.pool.swapQuote2({
            virtualPool: virtualPool!,
            config: poolConfigState!,
            swapBaseForQuote: false,
            swapMode: SwapMode.ExactIn,
            amountIn,
            slippageBps: 50,
            hasReferral: false,
            currentPoint: virtualPool!.poolState.activationPoint,
            eligibleForFirstSwapWithMinFee: false,
        })

        const quoteFromBuildCurve = dbcClient.pool.getQuoteFromInputAmount({
            config: curveConfig,
            swapBaseForQuote: false,
            swapMode: SwapMode.ExactIn,
            amountIn,
            slippageBps: 50,
        })

        expect(quoteFromBuildCurve.includedFeeInputAmount).toBe(amountIn)
        expect(quoteFromBuildCurve.excludedFeeInputAmount).toBe(
            expected.excludedFeeInputAmount
        )
        expect(quoteFromBuildCurve.outputAmount).toBe(expected.outputAmount)
        expect(quoteFromBuildCurve.minimumAmountOut!).toBe(
            expected.minimumAmountOut!
        )
        expect(quoteFromBuildCurve.tradingFee).toBe(expected.tradingFee)
        expect(quoteFromBuildCurve.protocolFee).toBe(expected.protocolFee)
        expect(quoteFromBuildCurve.referralFee).toBe(expected.referralFee)
        expect(quoteFromBuildCurve.nextSqrtPrice).toBe(expected.nextSqrtPrice)
    })

    test('getQuoteFromOutputAmount matches swapQuote2 at launch', async () => {
        const pool = await deriveDbcPoolAddress(
            NATIVE_MINT,
            baseMint.address,
            config.address
        )
        const virtualPool = await dbcClient.state.getPool(pool)
        const poolConfigState = await dbcClient.state.getPoolConfig(
            config.address
        )
        expect(virtualPool).not.toBeNull()
        expect(poolConfigState).not.toBeNull()

        const amountOut = 1_000_000n

        const expected = dbcClient.pool.swapQuote2({
            virtualPool: virtualPool!,
            config: poolConfigState!,
            swapBaseForQuote: false,
            swapMode: SwapMode.ExactOut,
            amountOut,
            slippageBps: 50,
            hasReferral: false,
            currentPoint: virtualPool!.poolState.activationPoint,
            eligibleForFirstSwapWithMinFee: false,
        })

        const quoteFromBuildCurve = dbcClient.pool.getQuoteFromOutputAmount({
            config: curveConfig,
            swapBaseForQuote: false,
            amountOut,
            slippageBps: 50,
        })

        expect(quoteFromBuildCurve.includedFeeInputAmount).toBe(
            expected.includedFeeInputAmount
        )
        expect(quoteFromBuildCurve.excludedFeeInputAmount).toBe(
            expected.excludedFeeInputAmount
        )
        expect(quoteFromBuildCurve.outputAmount).toBe(expected.outputAmount)
        expect(quoteFromBuildCurve.maximumAmountIn!).toBe(
            expected.maximumAmountIn!
        )
        expect(quoteFromBuildCurve.tradingFee).toBe(expected.tradingFee)
        expect(quoteFromBuildCurve.protocolFee).toBe(expected.protocolFee)
        expect(quoteFromBuildCurve.referralFee).toBe(expected.referralFee)
        expect(quoteFromBuildCurve.nextSqrtPrice).toBe(expected.nextSqrtPrice)
    })
})
