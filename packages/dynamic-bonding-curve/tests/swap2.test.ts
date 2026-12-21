import {
    generateKeyPairSigner,
    type Address,
    type KeyPairSigner,
} from '@solana/kit'
import type { LiteSVM } from 'litesvm'
import { test, describe, beforeEach, expect } from 'vitest'
import { buildTestCurveConfig, fundSol } from './utils/common'
import { createSvmRpc } from './utils/rpc'
import { initializeSVM, sendTransaction } from './utils/svm'
import { createNativeMint } from './utils/token'
import {
    ConfigParameters,
    deriveDbcPoolAddress,
    DynamicBondingCurveClient,
    NATIVE_MINT,
    Swap2Params,
    SwapMode,
} from '../src'

describe('swap2 Tests', { timeout: 60000 }, () => {
    let svm: LiteSVM
    let partner: KeyPairSigner
    let user: KeyPairSigner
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

        pool = await deriveDbcPoolAddress(
            NATIVE_MINT,
            baseMint.address,
            config.address
        )
    })

    test('swap2ExactIn', async () => {
        const swap2Param: Swap2Params = {
            swapMode: SwapMode.ExactIn,
            swapBaseForQuote: false,
            amountIn: 1000000000n,
            minimumAmountOut: 1n,
            owner: user,
            pool: pool,
            referralTokenAccount: null as Address | null,
            payer: user,
        }

        const { instructions } = await dbcClient.pool.swap2(swap2Param)

        await sendTransaction(svm, instructions, user)

        // Verify pool state after swap
        const virtualPool = await dbcClient.state.getPool(pool)
        expect(virtualPool).not.toBeNull()
        expect(virtualPool!.poolState.quoteReserve > 0n).toBe(true)
    })

    test('swap2PartialFill', async () => {
        const swap2Param: Swap2Params = {
            amountIn: 1000000000n,
            minimumAmountOut: 1n,
            swapBaseForQuote: false,
            swapMode: SwapMode.PartialFill,
            owner: user,
            pool: pool,
            referralTokenAccount: null as Address | null,
            payer: user,
        }

        const { instructions } = await dbcClient.pool.swap2(swap2Param)

        await sendTransaction(svm, instructions, user)

        // Verify pool state after swap
        const poolState = await dbcClient.state.getPool(pool)
        expect(poolState).not.toBeNull()
    })

    test('swap2ExactOut', async () => {
        const swap2Param: Swap2Params = {
            amountOut: 1000000n,
            maximumAmountIn: 1000000000n,
            swapBaseForQuote: false,
            swapMode: SwapMode.ExactOut,
            owner: user,
            pool: pool,
            referralTokenAccount: null as Address | null,
            payer: user,
        }

        const { instructions } = await dbcClient.pool.swap2(swap2Param)

        await sendTransaction(svm, instructions, user)

        // verify pool state after swap
        const poolState = await dbcClient.state.getPool(pool)
        expect(poolState).not.toBeNull()
    })
})
