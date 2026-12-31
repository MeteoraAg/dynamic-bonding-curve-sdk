import {
    generateKeyPairSigner,
    type Address,
    type KeyPairSigner,
} from '@solana/kit'
import type { LiteSVM } from 'litesvm'
import { beforeEach, describe, expect, test } from 'vitest'
import {
    ConfigParameters,
    deriveDbcPoolAddress,
    DynamicBondingCurveClient,
    NATIVE_MINT,
    TokenType,
} from '../src'
import { buildTestCurveConfig, fundSol } from './utils/common'
import { createSvmRpc } from './utils/rpc'
import { initializeSVM, sendTransaction } from './utils/svm'
import { createNativeMint } from './utils/token'
import { TRANSFER_HOOK_COUNTER_PROGRAM_ID } from './utils/transferHookCounter'

const TOKEN_NAME = 'TEST'
const TOKEN_SYMBOL = 'TEST'
const TOKEN_URI =
    'https://ipfs.io/ipfs/QmdcU6CRSNr6qYmyQAGjvFyZajEs9W1GH51rddCFw7S6p2'

describe('state query endpoints', { timeout: 90000 }, () => {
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

    test('cover every state endpoint for a standard SPL pool', async () => {
        const config = await generateKeyPairSigner()
        const baseMint = await generateKeyPairSigner()
        const curveConfig = buildTestCurveConfig()

        await createStandardConfigAndPool(config, baseMint, curveConfig)

        const pool = await derivePool(config.address, baseMint.address)
        await assertStateEndpoints({
            config: config.address,
            pool,
            baseMint: baseMint.address,
            owner: partner.address,
            creator: poolCreator.address,
            expectedTokenType: TokenType.SPLToken,
            expectTransferHook: false,
        })
    })

    test('getPoolConfigsByOwner filters on the fee claimer, not the leftover receiver', async () => {
        const config = await generateKeyPairSigner()
        const leftoverReceiver = await generateKeyPairSigner()
        const { instructions } = await dbcClient.partner.createConfig({
            config,
            feeClaimer: partner.address,
            leftoverReceiver: leftoverReceiver.address,
            payer: partner,
            quoteMint: NATIVE_MINT,
            ...buildTestCurveConfig(),
        })
        await sendTransaction(svm, instructions, partner)

        const [byFeeClaimer, byLeftoverReceiver] = await Promise.all([
            dbcClient.state.getPoolConfigsByOwner(partner.address),
            dbcClient.state.getPoolConfigsByOwner(leftoverReceiver.address),
        ])
        expectAccountListToContain(byFeeClaimer, config.address)
        expect(byLeftoverReceiver).toHaveLength(0)
    })

    test('cover every state endpoint for a transfer-hook pool', async () => {
        const config = await generateKeyPairSigner()
        const baseMint = await generateKeyPairSigner()
        const curveConfig = buildTransferHookCurveConfig()

        await createTransferHookConfigAndPool(config, baseMint, curveConfig)

        const pool = await derivePool(config.address, baseMint.address)
        await assertStateEndpoints({
            config: config.address,
            pool,
            baseMint: baseMint.address,
            owner: partner.address,
            creator: poolCreator.address,
            expectedTokenType: TokenType.Token2022,
            expectTransferHook: true,
        })
    })

    test('the kind lookups find nothing at an address that is not a pool or config', async () => {
        const unknown = (await generateKeyPairSigner()).address

        for (const address of [unknown, partner.address]) {
            expect(await dbcClient.state.getPoolWithKind(address)).toBeNull()
            expect(await dbcClient.state.isTransferHookPool(address)).toBe(
                false
            )
            expect(
                await dbcClient.state.getPoolConfigWithKind(address)
            ).toBeNull()
            expect(await dbcClient.state.isTransferHookConfig(address)).toBe(
                false
            )
        }
    })

    async function assertStateEndpoints(params: {
        config: Address
        pool: Address
        baseMint: Address
        owner: Address
        creator: Address
        expectedTokenType: TokenType
        expectTransferHook: boolean
    }) {
        const {
            config,
            pool,
            baseMint,
            owner,
            creator,
            expectedTokenType,
            expectTransferHook,
        } = params

        const [
            configState,
            poolState,
            configs,
            configsByOwner,
            pools,
            poolsByConfig,
            poolsByCreator,
            poolByBaseMint,
            migrationQuoteThreshold,
            quoteTokenProgress,
            baseTokenProgress,
            poolFeeMetrics,
            poolFeeBreakdown,
            poolsFeesByConfig,
            poolsFeesByCreator,
            poolSurplus,
        ] = await Promise.all([
            dbcClient.state.getPoolConfig(config),
            dbcClient.state.getPool(pool),
            dbcClient.state.getPoolConfigs(),
            dbcClient.state.getPoolConfigsByOwner(owner),
            dbcClient.state.getPools(),
            dbcClient.state.getPoolsByConfig(config),
            dbcClient.state.getPoolsByCreator(creator),
            dbcClient.state.getPoolByBaseMint(baseMint),
            dbcClient.state.getPoolMigrationQuoteThreshold(pool),
            dbcClient.state.getPoolQuoteTokenCurveProgress(pool),
            dbcClient.state.getPoolBaseTokenCurveProgress(pool),
            dbcClient.state.getPoolFeeMetrics(pool),
            dbcClient.state.getPoolFeeBreakdown(pool),
            dbcClient.state.getPoolsFeesByConfig(config),
            dbcClient.state.getPoolsFeesByCreator(creator),
            dbcClient.state.getPoolSurplus(pool),
        ])

        expect(configState).not.toBeNull()
        expect(configState!.tokenType).toBe(expectedTokenType)
        expect(poolState).not.toBeNull()
        expect(poolState!.poolState.baseMint).toBe(baseMint)

        expectAccountListToContain(configs, config)
        expectAccountListToContain(configsByOwner, config)
        expectAccountListToContain(pools, pool)
        expectAccountListToContain(poolsByConfig, pool)
        expectAccountListToContain(poolsByCreator, pool)
        expect(poolByBaseMint?.publicKey).toBe(pool)

        expect(migrationQuoteThreshold > 0n).toBe(true)
        expect(quoteTokenProgress).toBe(0)
        expect(baseTokenProgress).toBe(0)
        expect(poolFeeMetrics.total.totalTradingQuoteFee).toBe(0n)
        expect(poolFeeBreakdown.partner.unclaimedQuoteFee).toBe(0n)
        expectPoolFeeListToContain(poolsFeesByConfig, pool)
        expectPoolFeeListToContain(poolsFeesByCreator, pool)
        expect(poolSurplus.total).toBe(0n)
        expect(poolSurplus.partnerWithdrawn).toBe(false)
        expect(poolSurplus.creatorWithdrawn).toBe(false)

        const [poolKind, configKind] = await Promise.all([
            dbcClient.state.getPoolWithKind(pool),
            dbcClient.state.getPoolConfigWithKind(config),
        ])
        expect(poolKind!.isTransferHookPool).toBe(expectTransferHook)
        expect(poolKind!.virtualPool.poolState.baseMint).toBe(baseMint)
        expect(await dbcClient.state.isTransferHookPool(pool)).toBe(
            expectTransferHook
        )
        expect(configKind!.poolConfig.tokenType).toBe(expectedTokenType)
        expect(await dbcClient.state.isTransferHookConfig(config)).toBe(
            expectTransferHook
        )
        expect(configKind!.transferHookConfig?.transferHookProgram).toBe(
            expectTransferHook ? TRANSFER_HOOK_COUNTER_PROGRAM_ID : undefined
        )

        const [poolMetadata, partnerMetadata] = await Promise.all([
            dbcClient.state.getPoolMetadata(pool),
            dbcClient.state.getPartnerMetadata(owner),
        ])
        expect(poolMetadata).toBeNull()
        expect(partnerMetadata).toBeNull()
    }

    async function createStandardConfigAndPool(
        config: KeyPairSigner,
        baseMint: KeyPairSigner,
        curveConfig: ConfigParameters
    ) {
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
    }

    async function createTransferHookConfigAndPool(
        config: KeyPairSigner,
        baseMint: KeyPairSigner,
        curveConfig: ConfigParameters
    ) {
        const { instructions: createConfigInstructions } =
            await dbcClient.partner.createConfigWithTransferHook({
                config,
                feeClaimer: partner.address,
                leftoverReceiver: partner.address,
                payer: partner,
                quoteMint: NATIVE_MINT,
                transferHookProgram: TRANSFER_HOOK_COUNTER_PROGRAM_ID,
                ...curveConfig,
            })
        await sendTransaction(svm, createConfigInstructions, partner)

        const { instructions: createPoolInstructions } =
            await dbcClient.creator.createPoolWithTransferHook({
                baseMint,
                config: config.address,
                name: TOKEN_NAME,
                symbol: TOKEN_SYMBOL,
                uri: TOKEN_URI,
                payer: poolCreator,
                poolCreator,
                transferHookProgram: TRANSFER_HOOK_COUNTER_PROGRAM_ID,
            })
        await sendTransaction(svm, createPoolInstructions, poolCreator)
    }
})

function buildTransferHookCurveConfig(): ConfigParameters {
    return {
        ...buildTestCurveConfig(),
        tokenType: TokenType.Token2022,
    }
}

function derivePool(config: Address, baseMint: Address): Promise<Address> {
    return deriveDbcPoolAddress(NATIVE_MINT, baseMint, config)
}

function expectAccountListToContain(
    accounts: Array<{ publicKey: Address }>,
    expected: Address
) {
    expect(accounts.map((account) => account.publicKey)).toContain(expected)
}

function expectPoolFeeListToContain(
    fees: Array<{ poolAddress: Address }>,
    expectedPool: Address
) {
    expect(fees.map((fee) => fee.poolAddress)).toContain(expectedPool)
}
