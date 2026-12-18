import {
    generateKeyPairSigner,
    type Address,
    type KeyPairSigner,
} from '@solana/kit'
import type { LiteSVM } from 'litesvm'
import { beforeEach, describe, expect, test } from 'vitest'
import {
    deriveDbcPoolAddress,
    DynamicBondingCurveClient,
    NATIVE_MINT,
} from '../src'
import {
    buildTestCurveConfig,
    buildTransferFeeQuoteCurveConfig,
    fundSol,
} from './utils/common'
import { createSvmRpc } from './utils/rpc'
import { initializeSVM, sendTransaction } from './utils/svm'
import { createNativeMint } from './utils/token'
import {
    createDbcTokenBadge,
    createTransferFeeQuoteMint,
} from './utils/tokenBadgeFlow'

const TOKEN_NAME = 'TEST'
const TOKEN_SYMBOL = 'TEST'
const TOKEN_URI =
    'https://ipfs.io/ipfs/QmdcU6CRSNr6qYmyQAGjvFyZajEs9W1GH51rddCFw7S6p2'

describe('createConfigAndPool', { timeout: 60000 }, () => {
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

    test('creates a config and pool in a single transaction', async () => {
        const config = await generateKeyPairSigner()
        const baseMint = await generateKeyPairSigner()
        const curveConfig = buildTestCurveConfig()

        const { instructions } = await dbcClient.partner.createConfigAndPool({
            config,
            feeClaimer: partner.address,
            leftoverReceiver: partner.address,
            payer: poolCreator,
            quoteMint: NATIVE_MINT,
            ...curveConfig,
            preCreatePoolParam: {
                baseMint,
                name: TOKEN_NAME,
                symbol: TOKEN_SYMBOL,
                uri: TOKEN_URI,
                poolCreator,
            },
        })
        await sendTransaction(svm, instructions, poolCreator)

        const pool: Address = await deriveDbcPoolAddress(
            NATIVE_MINT,
            baseMint.address,
            config.address
        )

        expect(
            await dbcClient.state.getPoolConfig(config.address)
        ).not.toBeNull()
        expect(await dbcClient.state.getPool(pool)).not.toBeNull()
    })

    test('accepts a badged quote mint with a transfer fee without transferFeeParameters', async () => {
        const admin = await generateKeyPairSigner()
        const operator = await generateKeyPairSigner()
        for (const account of [admin, operator]) {
            fundSol(svm, account.address)
        }
        const quoteMint = await createTransferFeeQuoteMint(svm, admin, 100)
        const tokenBadge = await createDbcTokenBadge(
            svm,
            admin,
            operator,
            quoteMint
        )

        const config = await generateKeyPairSigner()
        const baseMint = await generateKeyPairSigner()
        const curveConfig = buildTransferFeeQuoteCurveConfig()

        await expect(
            dbcClient.partner.createConfig({
                config: await generateKeyPairSigner(),
                feeClaimer: partner.address,
                leftoverReceiver: partner.address,
                payer: poolCreator,
                quoteMint,
                tokenBadge,
                ...curveConfig,
            })
        ).rejects.toThrow('Quote mint has a non-zero transfer fee')

        const { instructions } = await dbcClient.partner.createConfigAndPool({
            config,
            feeClaimer: partner.address,
            leftoverReceiver: partner.address,
            payer: poolCreator,
            quoteMint,
            tokenBadge,
            ...curveConfig,
            preCreatePoolParam: {
                baseMint,
                name: TOKEN_NAME,
                symbol: TOKEN_SYMBOL,
                uri: TOKEN_URI,
                poolCreator,
            },
        })
        await sendTransaction(svm, instructions, poolCreator)

        const configState = await dbcClient.state.getPoolConfig(config.address)
        expect(configState!.quoteMint).toBe(quoteMint)
        expect(configState!.transferFeeBasisPoints).toBe(0)
        expect(
            await dbcClient.state.getPool(
                await deriveDbcPoolAddress(
                    quoteMint,
                    baseMint.address,
                    config.address
                )
            )
        ).not.toBeNull()
    })

    test('accepts a zero-fee quote mint with a revoked transfer fee authority without a badge', async () => {
        const quoteMint = await createTransferFeeQuoteMint(
            svm,
            partner,
            0,
            null
        )
        const config = await generateKeyPairSigner()

        const { instructions } = await dbcClient.partner.createConfig({
            config,
            feeClaimer: partner.address,
            leftoverReceiver: partner.address,
            payer: partner,
            quoteMint,
            ...buildTestCurveConfig(),
        })
        await sendTransaction(svm, instructions, partner)

        const configState = await dbcClient.state.getPoolConfig(config.address)
        expect(configState!.quoteMint).toBe(quoteMint)
    })

    test('treats a zero maximum fee as a zero transfer fee', async () => {
        const quoteMint = await createTransferFeeQuoteMint(
            svm,
            partner,
            100,
            null,
            0n
        )
        const config = await generateKeyPairSigner()

        const { instructions } = await dbcClient.partner.createConfig({
            config,
            feeClaimer: partner.address,
            leftoverReceiver: partner.address,
            payer: partner,
            quoteMint,
            ...buildTestCurveConfig(),
        })
        await sendTransaction(svm, instructions, partner)

        const configState = await dbcClient.state.getPoolConfig(config.address)
        expect(configState!.quoteMint).toBe(quoteMint)
        expect(configState!.version).toBe(1)
        expect(configState!.transferFeeFlag).toBe(0)
    })
})
