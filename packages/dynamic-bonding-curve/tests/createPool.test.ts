import { generateKeyPairSigner, type KeyPairSigner } from '@solana/kit'
import type { LiteSVM } from 'litesvm'
import { test, describe, beforeEach, expect } from 'vitest'
import { buildTestCurveConfig, fundSol } from './utils/common'
import { createSvmRpc } from './utils/rpc'
import { initializeSVM, sendTransaction } from './utils/svm'
import { createNativeMint } from './utils/token'
import {
    DammV2BaseFeeMode,
    DammV2DynamicFeeMode,
    DynamicBondingCurveClient,
    MigratedCollectFeeMode,
    NATIVE_MINT,
    deriveDbcPoolAddress,
} from '../src'

describe('createPool tests', { timeout: 60000 }, () => {
    let svm: LiteSVM
    let partner: KeyPairSigner
    let poolCreator: KeyPairSigner
    let dbcClient: DynamicBondingCurveClient

    beforeEach(async () => {
        svm = initializeSVM()
        createNativeMint(svm)
        partner = await generateKeyPairSigner()
        poolCreator = await generateKeyPairSigner()

        for (const account of [partner, poolCreator]) {
            fundSol(svm, account.address)
        }

        dbcClient = new DynamicBondingCurveClient(createSvmRpc(svm))
    })

    test('createPool', async () => {
        const curveConfig = buildTestCurveConfig()
        const config = await generateKeyPairSigner()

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

        const baseMint = await generateKeyPairSigner()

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

        const pool = await deriveDbcPoolAddress(
            NATIVE_MINT,
            baseMint.address,
            config.address
        )
        const poolState = await dbcClient.state.getPool(pool)
        expect(poolState).not.toBeNull()
    })

    test('createPool with output token fee mode', async () => {
        const curveConfig = buildTestCurveConfig({
            migratedPoolFee: {
                collectFeeMode: MigratedCollectFeeMode.OutputToken,
                dynamicFee: DammV2DynamicFeeMode.Enabled,
                poolFeeBps: 120,
                baseFeeMode: DammV2BaseFeeMode.FeeTimeSchedulerLinear,
            },
        })
        const config = await generateKeyPairSigner()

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

        const baseMint = await generateKeyPairSigner()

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

        const pool = await deriveDbcPoolAddress(
            NATIVE_MINT,
            baseMint.address,
            config.address
        )
        const poolState = await dbcClient.state.getPool(pool)
        expect(poolState).not.toBeNull()
    })

    test('createPool with compounding fee mode', async () => {
        const curveConfig = buildTestCurveConfig({
            migratedPoolFee: {
                collectFeeMode: MigratedCollectFeeMode.Compounding,
                dynamicFee: DammV2DynamicFeeMode.Enabled,
                poolFeeBps: 120,
                compoundingFeeBps: 500,
                baseFeeMode: DammV2BaseFeeMode.FeeTimeSchedulerLinear,
            },
        })
        const config = await generateKeyPairSigner()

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

        const baseMint = await generateKeyPairSigner()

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

        const pool = await deriveDbcPoolAddress(
            NATIVE_MINT,
            baseMint.address,
            config.address
        )
        const poolState = await dbcClient.state.getPool(pool)
        expect(poolState).not.toBeNull()
    })
})
