import { generateKeyPairSigner, type KeyPairSigner } from '@solana/kit'
import type { LiteSVM } from 'litesvm'
import { test, describe, beforeEach, expect } from 'vitest'
import {
    DynamicBondingCurveClient,
    NATIVE_MINT,
    SwapMode,
    TokenType,
    getQuoteFromInputAmount,
} from '../src'
import { buildTestCurveConfig } from './utils/common'
import { createSvmRpc } from './utils/rpc'
import { createNativeMint } from './utils/token'
import {
    createAndFundWallet,
    initializeSVM,
    sendTransaction,
} from './utils/svm'

describe('getQuoteFrom with a decoded PoolConfig', { timeout: 60000 }, () => {
    let svm: LiteSVM
    let partner: KeyPairSigner
    let dbcClient: DynamicBondingCurveClient

    beforeEach(async () => {
        svm = initializeSVM()
        createNativeMint(svm)
        partner = await createAndFundWallet(svm)
        dbcClient = new DynamicBondingCurveClient(createSvmRpc(svm))
    })

    test('quotes the same as the ConfigParameters it was created from', async () => {
        const curveConfig = buildTestCurveConfig()
        const config = await generateKeyPairSigner()
        const { instructions } = await dbcClient.partner.createConfig2({
            config,
            feeClaimer: partner.address,
            leftoverReceiver: partner.address,
            payer: partner,
            quoteMint: NATIVE_MINT,
            ...curveConfig,
        })
        await sendTransaction(svm, instructions, partner)

        const poolConfig = await dbcClient.state.getPoolConfig(config.address)
        expect(poolConfig).not.toBeNull()

        const params = {
            swapBaseForQuote: false,
            swapMode: SwapMode.ExactIn as const,
            amountIn: 1_000_000_000n,
            slippageBps: 50,
        }
        const fromParameters = getQuoteFromInputAmount({
            ...params,
            config: curveConfig,
        })
        const fromPoolConfig = getQuoteFromInputAmount({
            ...params,
            config: poolConfig!,
        })

        expect(fromParameters.outputAmount > 0n).toBe(true)
        expect(fromPoolConfig).toEqual(fromParameters)
        expect(() =>
            getQuoteFromInputAmount({
                ...params,
                config: poolConfig!,
                quoteTokenFlag: TokenType.Token2022,
            })
        ).toThrow('quoteTokenFlag 1 does not match config.quoteTokenFlag 0')
    })
})
