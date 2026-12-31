import {
    generateKeyPairSigner,
    type Address,
    type KeyPairSigner,
} from '@solana/kit'
import type { LiteSVM } from 'litesvm'
import { beforeEach, describe, expect, test } from 'vitest'
import {
    deriveDbcPoolAddress,
    deriveDbcPoolMetadata,
    DynamicBondingCurveClient,
    NATIVE_MINT,
} from '../src'
import { buildTestCurveConfig, fundSol } from './utils/common'
import { createSvmRpc } from './utils/rpc'
import { initializeSVM, sendTransaction } from './utils/svm'
import { createNativeMint } from './utils/token'

const TOKEN_NAME = 'TEST'
const TOKEN_SYMBOL = 'TEST'
const TOKEN_URI =
    'https://ipfs.io/ipfs/QmdcU6CRSNr6qYmyQAGjvFyZajEs9W1GH51rddCFw7S6p2'

describe('metadata endpoints', { timeout: 60000 }, () => {
    let svm: LiteSVM
    let partner: KeyPairSigner
    let poolCreator: KeyPairSigner
    let dbcClient: DynamicBondingCurveClient
    let config: KeyPairSigner
    let baseMint: KeyPairSigner
    let pool: Address

    beforeEach(async () => {
        svm = initializeSVM()
        createNativeMint(svm)
        partner = await generateKeyPairSigner()
        poolCreator = await generateKeyPairSigner()
        config = await generateKeyPairSigner()
        baseMint = await generateKeyPairSigner()

        for (const account of [partner, poolCreator]) {
            fundSol(svm, account.address)
        }

        dbcClient = new DynamicBondingCurveClient(createSvmRpc(svm))

        const curveConfig = buildTestCurveConfig()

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

        const { instructions: createPoolInstructions } =
            await dbcClient.creator.createPool({
                baseMint,
                config: config.address,
                name: TOKEN_NAME,
                symbol: TOKEN_SYMBOL,
                uri: TOKEN_URI,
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

    test('createPartnerMetadata then getPartnerMetadata returns it', async () => {
        const { instructions } = await dbcClient.partner.createPartnerMetadata({
            name: 'Partner Name',
            website: 'https://partner.example',
            logo: 'https://partner.example/logo.png',
            feeClaimer: partner,
            payer: partner,
        })
        await sendTransaction(svm, instructions, partner)

        const metadata = await dbcClient.state.getPartnerMetadata(
            partner.address
        )
        expect(metadata?.name).toBe('Partner Name')
        expect(metadata?.feeClaimer).toBe(partner.address)
    })

    test('createPoolMetadata then getPoolMetadata returns it', async () => {
        const { instructions } = await dbcClient.creator.createPoolMetadata({
            virtualPool: pool,
            name: 'Pool Name',
            website: 'https://pool.example',
            logo: 'https://pool.example/logo.png',
            creator: poolCreator,
            payer: poolCreator,
        })
        await sendTransaction(svm, instructions, poolCreator)

        const metadata = await dbcClient.state.getPoolMetadata(pool)
        expect(metadata?.name).toBe('Pool Name')
        expect(metadata?.virtualPool).toBe(pool)
    })

    test('getPoolMetadata returns null for an address that holds lamports and no data', async () => {
        const freshPool = (await generateKeyPairSigner()).address
        fundSol(svm, await deriveDbcPoolMetadata(freshPool))

        expect(await dbcClient.state.getPoolMetadata(freshPool)).toBeNull()
    })
})
