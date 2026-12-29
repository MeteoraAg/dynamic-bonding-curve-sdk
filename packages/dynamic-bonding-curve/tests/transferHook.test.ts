import {
    address,
    generateKeyPairSigner,
    getAddressEncoder,
    getProgramDerivedAddress,
    unwrapOption,
    type Account,
    type Address,
    type Instruction,
    type KeyPairSigner,
    type TransactionSigner,
} from '@solana/kit'
import {
    fetchMint,
    findExtraAccountMetaListPda,
    getExtraAccountMetasEncoder,
    TOKEN_2022_PROGRAM_ADDRESS,
    type Mint,
} from '@solana-program/token-2022'
import type { LiteSVM } from 'litesvm'
import { beforeEach, describe, expect, test } from 'vitest'
import {
    CollectFeeMode,
    deriveDbcPoolAddress,
    deriveDbcPoolAuthority,
    DYNAMIC_BONDING_CURVE_PROGRAM_ID,
    DynamicBondingCurveClient,
    NATIVE_MINT,
    SwapMode,
    TokenType,
    type ConfigParameters,
    type FirstBuyWithTransferHookParams,
    type Swap2Params,
    type SwapQuote2Result,
    type VirtualPool,
} from '../src'
import { fetchConfigWithTransferHook } from '../src/generated/dynamic-bonding-curve'
import { buildTestCurveConfig, fundSol } from './utils/common'
import { createSvmRpc } from './utils/rpc'
import { initializeSVM, sendTransaction } from './utils/svm'
import {
    associatedTokenAddress,
    createNativeMint,
    getOrCreateAssociatedTokenAccount,
    getTokenAmount,
} from './utils/token'
import {
    deriveExtraAccountMetaList,
    getCounterValue,
    getTransferHookRemainingAccounts,
    initializeExtraAccountMetaListInstruction,
    TRANSFER_HOOK_COUNTER_PROGRAM_ID,
} from './utils/transferHookCounter'

const TOKEN_NAME = 'TEST'
const TOKEN_SYMBOL = 'TEST'
const TOKEN_URI =
    'https://ipfs.io/ipfs/QmdcU6CRSNr6qYmyQAGjvFyZajEs9W1GH51rddCFw7S6p2'

let svm: LiteSVM
let rpc: ReturnType<typeof createSvmRpc>
let partner: KeyPairSigner
let poolCreator: KeyPairSigner
let user: KeyPairSigner
let dbcClient: DynamicBondingCurveClient

describe('transfer hook SDK tests', { timeout: 90000 }, () => {
    beforeEach(async () => {
        svm = initializeSVM()
        createNativeMint(svm)
        rpc = createSvmRpc(svm)
        partner = await generateKeyPairSigner()
        poolCreator = await generateKeyPairSigner()
        user = await generateKeyPairSigner()

        for (const account of [partner, poolCreator, user]) {
            fundSol(svm, account.address)
        }

        dbcClient = new DynamicBondingCurveClient(rpc)
    })

    test('createConfigWithTransferHook creates a transfer-hook config', async () => {
        const config = await generateKeyPairSigner()
        const curveConfig = buildTransferHookCurveConfig()

        const { instructions } =
            await dbcClient.partner.createConfigWithTransferHook({
                config,
                feeClaimer: partner.address,
                leftoverReceiver: partner.address,
                payer: partner,
                quoteMint: NATIVE_MINT,
                transferHookProgram: TRANSFER_HOOK_COUNTER_PROGRAM_ID,
                ...curveConfig,
            })

        await sendTransaction(svm, instructions, partner)

        const configState = await dbcClient.state.getPoolConfig(config.address)
        expect(configState).not.toBeNull()
        expect(configState!.tokenType).toBe(TokenType.Token2022)

        const configWithTransferHook = await fetchConfigWithTransferHook(
            rpc,
            config.address
        )
        expect(configWithTransferHook.data.transferHookProgram).toBe(
            TRANSFER_HOOK_COUNTER_PROGRAM_ID
        )
    })

    test('createPoolWithTransferHook initializes a transfer-hook pool', async () => {
        const { config } = await createTransferHookConfig()
        const baseMint = await generateKeyPairSigner()

        await createTransferHookPool(config.address, baseMint)

        const pool = await derivePool(config.address, baseMint.address)
        const poolState = await dbcClient.state.getPool(pool)
        expect(poolState).not.toBeNull()

        const mintInfo = await fetchMint(rpc, baseMint.address)
        const transferHook = getTransferHook(mintInfo)
        expect(transferHook).not.toBeNull()
        expect(transferHook!.programId).toBe(TRANSFER_HOOK_COUNTER_PROGRAM_ID)
        expect(transferHook!.authority).toBe(await deriveDbcPoolAuthority())
    })

    test('createConfigAndPoolWithTransferHook creates config and pool in one transaction', async () => {
        const config = await generateKeyPairSigner()
        const baseMint = await generateKeyPairSigner()
        const curveConfig = buildTransferHookCurveConfig()
        const pool = await derivePool(config.address, baseMint.address)

        const { instructions } =
            await dbcClient.partner.createConfigAndPoolWithTransferHook({
                config,
                feeClaimer: partner.address,
                leftoverReceiver: partner.address,
                payer: poolCreator,
                quoteMint: NATIVE_MINT,
                transferHookProgram: TRANSFER_HOOK_COUNTER_PROGRAM_ID,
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

        expect(
            await dbcClient.state.getPoolConfig(config.address)
        ).not.toBeNull()
        expect(await dbcClient.state.getPool(pool)).not.toBeNull()
    })

    test('swap2WithTransferHook executes the hook program', async () => {
        const { baseMint, pool } = await createPoolAndHookAccounts()
        const amountIn = 1n
        const params: Swap2Params = {
            swapMode: SwapMode.ExactIn,
            swapBaseForQuote: false,
            amountIn,
            minimumAmountOut: 0n,
            owner: user,
            pool,
            referralTokenAccount: null,
            payer: user,
        }

        const { instructions } =
            await dbcClient.pool.swap2WithTransferHook(params)
        await sendTransaction(svm, instructions, user)

        expect(await dbcClient.state.getPool(pool)).not.toBeNull()
        expect(await getCounterValue(svm, baseMint.address)).toBe(1)
    })

    test('swap2WithTransferHook sends the output to a receiver', async () => {
        const { baseMint, pool } = await createPoolAndHookAccounts()
        const receiver = await generateKeyPairSigner()

        const { instructions } = await dbcClient.pool.swap2WithTransferHook({
            swapMode: SwapMode.ExactIn,
            swapBaseForQuote: false,
            amountIn: 1_000_000n,
            minimumAmountOut: 0n,
            owner: user,
            pool,
            referralTokenAccount: null,
            receiver: receiver.address,
        })
        await sendTransaction(svm, instructions, user)

        const receiverAccount = await associatedTokenAddress(
            baseMint.address,
            receiver.address,
            TOKEN_2022_PROGRAM_ADDRESS
        )
        const userAccount = await associatedTokenAddress(
            baseMint.address,
            user.address,
            TOKEN_2022_PROGRAM_ADDRESS
        )
        expect(getTokenAmount(svm, receiverAccount) > 0n).toBe(true)
        expect(svm.getAccount(userAccount).exists).toBe(false)
        expect(await getCounterValue(svm, baseMint.address)).toBe(1)
    })

    test('swap2WithTransferHook resolves hook accounts for a token account the swap creates', async () => {
        const { baseMint, pool } = await createPoolAndHookAccounts()
        await useDestinationOwnerHookAccount(baseMint.address)
        const receiver = await generateKeyPairSigner()
        const params: Swap2Params = {
            swapMode: SwapMode.ExactIn,
            swapBaseForQuote: false,
            amountIn: 1_000_000n,
            minimumAmountOut: 0n,
            owner: user,
            pool,
            referralTokenAccount: null,
        }

        const [own, received] = await Promise.all([
            dbcClient.pool.swap2WithTransferHook(params),
            dbcClient.pool.swap2WithTransferHook({
                ...params,
                receiver: receiver.address,
            }),
        ])

        const userRecord = await deriveRecordAccount(user.address)
        const receiverRecord = await deriveRecordAccount(receiver.address)
        const ownAccounts = getSwapInstruction(own.instructions).accounts!
        const receivedAccounts = getSwapInstruction(
            received.instructions
        ).accounts!
        expect(ownAccounts.map(({ address }) => address)).toContain(userRecord)
        const receivedAddresses = receivedAccounts.map(({ address }) => address)
        expect(receivedAddresses).toContain(receiverRecord)
        expect(receivedAddresses).not.toContain(userRecord)
    })

    test('claimPartnerTradingFee2 resolves hook accounts for a receiver without a token account', async () => {
        const { baseMint, pool } = await createPoolAndHookAccounts()
        await useDestinationOwnerHookAccount(baseMint.address)
        const receiver = await generateKeyPairSigner()

        const { instructions } =
            await dbcClient.partner.claimPartnerTradingFee2({
                feeClaimer: partner,
                payer: partner,
                pool,
                maxBaseAmount: 1n,
                maxQuoteAmount: 1n,
                receiver: receiver.address,
            })

        expect(
            instructions.flatMap(({ accounts }) =>
                (accounts ?? []).map(({ address }) => address)
            )
        ).toContain(await deriveRecordAccount(receiver.address))
    })

    test.each([
        ['does not exist', false],
        ['only holds lamports', true],
    ])(
        'swaps and claims with a hook whose extra account list %s',
        async (_, fundList) => {
            // The compute budget builtin accepts any instruction, so it can
            // stand in for a hook that needs no extra accounts.
            const transferHookProgram = address(
                'ComputeBudget111111111111111111111111111111'
            )
            const config = await generateKeyPairSigner()
            const baseMint = await generateKeyPairSigner()
            const { instructions } =
                await dbcClient.partner.createConfigAndPoolWithTransferHook({
                    ...buildTransferHookCurveConfig(),
                    collectFeeMode: CollectFeeMode.OutputToken,
                    config,
                    feeClaimer: partner.address,
                    leftoverReceiver: partner.address,
                    payer: poolCreator,
                    quoteMint: NATIVE_MINT,
                    transferHookProgram,
                    preCreatePoolParam: {
                        baseMint,
                        name: TOKEN_NAME,
                        symbol: TOKEN_SYMBOL,
                        uri: TOKEN_URI,
                        poolCreator,
                    },
                })
            await sendTransaction(svm, instructions, poolCreator)
            if (fundList) {
                const [list] = await findExtraAccountMetaListPda(
                    { mint: baseMint.address },
                    { programAddress: transferHookProgram }
                )
                fundSol(svm, list)
            }

            const pool = await derivePool(config.address, baseMint.address)
            const swapParams = {
                swapMode: SwapMode.ExactIn,
                minimumAmountOut: 0n,
                owner: user,
                pool,
            } as const
            const referralTokenAccount =
                await getOrCreateAssociatedTokenAccount(
                    svm,
                    user,
                    baseMint.address,
                    (await generateKeyPairSigner()).address,
                    TOKEN_2022_PROGRAM_ADDRESS
                )
            const buy = await dbcClient.pool.swap2WithTransferHook({
                ...swapParams,
                swapBaseForQuote: false,
                amountIn: 1_000_000n,
                referralTokenAccount,
            })
            await sendTransaction(svm, buy.instructions, user)
            expect(getTokenAmount(svm, referralTokenAccount) > 0n).toBe(true)

            const sell = await dbcClient.pool.swap2WithTransferHook({
                ...swapParams,
                swapBaseForQuote: true,
                amountIn: 1_000n,
                referralTokenAccount: null,
            })
            await sendTransaction(svm, sell.instructions, user)

            const claim = await dbcClient.partner.claimPartnerTradingFee2({
                feeClaimer: partner,
                payer: partner,
                pool,
                maxBaseAmount: 1_000n,
                maxQuoteAmount: 0n,
                receiver: partner.address,
            })
            await sendTransaction(svm, claim.instructions, partner)
            const claimed = await associatedTokenAddress(
                baseMint.address,
                partner.address,
                TOKEN_2022_PROGRAM_ADDRESS
            )
            expect(getTokenAmount(svm, claimed)).toBe(1_000n)
        }
    )

    test('swap2WithTransferHook skips base referral hook accounts when the referral fee is in quote', async () => {
        const { pool } = await createPoolAndHookAccounts()
        const referralTokenAccount = await getOrCreateAssociatedTokenAccount(
            svm,
            user,
            NATIVE_MINT,
            (await generateKeyPairSigner()).address
        )
        const params: Swap2Params = {
            swapMode: SwapMode.ExactIn,
            swapBaseForQuote: false,
            amountIn: 1_000_000n,
            minimumAmountOut: 0n,
            owner: user,
            pool,
            referralTokenAccount: null,
            payer: user,
        }

        const [swap, referralSwap] = await Promise.all([
            dbcClient.pool.swap2WithTransferHook(params),
            dbcClient.pool.swap2WithTransferHook({
                ...params,
                referralTokenAccount,
            }),
        ])
        expect(
            getSwapInstruction(referralSwap.instructions).accounts?.length
        ).toBe(getSwapInstruction(swap.instructions).accounts?.length)

        await sendTransaction(svm, referralSwap.instructions, user)

        expect(getTokenAmount(svm, referralTokenAccount) > 0n).toBe(true)
    })

    test('rejects standard builders for transfer-hook configs and pools', async () => {
        const { config, pool } = await createPoolAndHookAccounts()
        const createPoolParams = {
            baseMint: await generateKeyPairSigner(),
            config: config.address,
            name: TOKEN_NAME,
            symbol: TOKEN_SYMBOL,
            uri: TOKEN_URI,
            payer: poolCreator,
            poolCreator,
        }

        await expect(
            dbcClient.creator.createPool(createPoolParams)
        ).rejects.toThrow('Config uses a transfer hook')
        await expect(
            dbcClient.creator.createPoolWithTransferHook({
                ...createPoolParams,
                transferHookProgram: (await generateKeyPairSigner()).address,
            })
        ).rejects.toThrow('Transfer hook program does not match config')
        await expect(
            dbcClient.pool.swap2({
                swapMode: SwapMode.ExactIn,
                swapBaseForQuote: false,
                amountIn: 1n,
                minimumAmountOut: 0n,
                owner: user,
                pool,
                referralTokenAccount: null,
                payer: user,
            })
        ).rejects.toThrow('Pool uses a transfer hook')
        await expect(
            dbcClient.partner.claimPartnerTradingFee({
                feeClaimer: partner,
                payer: partner,
                pool,
                maxBaseAmount: 1n,
                maxQuoteAmount: 1n,
            })
        ).rejects.toThrow('Pool uses a transfer hook')
    })

    test('createPoolWithFirstBuyWithTransferHook bundles pool init, extra metas, and first buy', async () => {
        const { config, curveConfig } = await createTransferHookConfig({
            enableFirstSwapWithMinFee: true,
        })
        const baseMint = await generateKeyPairSigner()
        const amountIn = 1_000_000n
        const transferHookAccounts = await getTransferHookRemainingAccounts(
            baseMint.address
        )
        const tx =
            await dbcClient.creator.createPoolWithFirstBuyWithTransferHook({
                createPoolParam: {
                    baseMint,
                    config: config.address,
                    name: TOKEN_NAME,
                    symbol: TOKEN_SYMBOL,
                    uri: TOKEN_URI,
                    payer: poolCreator,
                    poolCreator,
                    transferHookProgram: TRANSFER_HOOK_COUNTER_PROGRAM_ID,
                },
                firstBuyParam: {
                    buyer: poolCreator,
                    buyAmount: amountIn,
                    minimumAmountOut: 0n,
                    referralTokenAccount: null,
                    ...transferHookAccounts,
                },
            })

        const initMetaInstruction =
            await initializeExtraAccountMetaListInstruction({
                payer: poolCreator,
                mint: baseMint.address,
            })
        const bundledInstructions = insertAfterFirstInstruction(
            tx.instructions,
            [initMetaInstruction]
        )
        await sendTransaction(svm, bundledInstructions, poolCreator)

        const pool = await derivePool(config.address, baseMint.address)
        const poolState = await dbcClient.state.getPool(pool)
        expect(poolState).not.toBeNull()
        expect(await getCounterValue(svm, baseMint.address)).toBe(1)
        expectFirstSwapMinFee(poolState!, curveConfig, amountIn)
    })

    test('createPoolWithPartnerAndCreatorFirstBuyWithTransferHook executes both transfer-hook swaps', async () => {
        const { config } = await createTransferHookConfig({
            enableFirstSwapWithMinFee: true,
        })
        const baseMint = await generateKeyPairSigner()
        const partnerAmountIn = 1n
        const creatorAmountIn = 1n
        const transferHookAccounts = await getTransferHookRemainingAccounts(
            baseMint.address
        )

        const tx =
            await dbcClient.creator.createPoolWithPartnerAndCreatorFirstBuyWithTransferHook(
                {
                    createPoolParam: {
                        baseMint,
                        config: config.address,
                        name: TOKEN_NAME,
                        symbol: TOKEN_SYMBOL,
                        uri: TOKEN_URI,
                        payer: poolCreator,
                        poolCreator,
                        transferHookProgram: TRANSFER_HOOK_COUNTER_PROGRAM_ID,
                    },
                    partnerFirstBuyParam: {
                        partner: poolCreator,
                        receiver: poolCreator.address,
                        buyAmount: partnerAmountIn,
                        minimumAmountOut: 0n,
                        referralTokenAccount: null,
                        ...transferHookAccounts,
                    },
                    creatorFirstBuyParam: {
                        creator: poolCreator,
                        receiver: poolCreator.address,
                        buyAmount: creatorAmountIn,
                        minimumAmountOut: 0n,
                        referralTokenAccount: null,
                        ...transferHookAccounts,
                    },
                }
            )

        const initMetaInstruction =
            await initializeExtraAccountMetaListInstruction({
                payer: poolCreator,
                mint: baseMint.address,
            })
        const bundledInstructions = insertAfterFirstInstruction(
            tx.instructions,
            [initMetaInstruction]
        )
        await sendTransaction(svm, bundledInstructions, poolCreator)

        const pool = await derivePool(config.address, baseMint.address)
        expect(await dbcClient.state.getPool(pool)).not.toBeNull()
        expect(await getCounterValue(svm, baseMint.address)).toBe(2)
    })

    test('createConfigAndPoolWithFirstBuyWithTransferHook returns config and bundled pool transactions', async () => {
        const config = await generateKeyPairSigner()
        const baseMint = await generateKeyPairSigner()
        const amountIn = 1_000_000n
        const curveConfig = buildTransferHookCurveConfig({
            enableFirstSwapWithMinFee: true,
        })
        const transferHookAccounts = await getTransferHookRemainingAccounts(
            baseMint.address
        )

        const { createConfigInstructions, createPoolWithFirstBuyInstructions } =
            await dbcClient.partner.createConfigAndPoolWithFirstBuyWithTransferHook(
                {
                    config,
                    feeClaimer: partner.address,
                    leftoverReceiver: partner.address,
                    payer: poolCreator,
                    quoteMint: NATIVE_MINT,
                    transferHookProgram: TRANSFER_HOOK_COUNTER_PROGRAM_ID,
                    ...curveConfig,
                    preCreatePoolParam: {
                        baseMint,
                        name: TOKEN_NAME,
                        symbol: TOKEN_SYMBOL,
                        uri: TOKEN_URI,
                        poolCreator,
                    },
                    firstBuyParam: {
                        buyer: poolCreator,
                        buyAmount: amountIn,
                        minimumAmountOut: 0n,
                        referralTokenAccount: null,
                        ...transferHookAccounts,
                    },
                }
            )

        await sendTransaction(svm, createConfigInstructions, poolCreator)

        const initMetaInstruction =
            await initializeExtraAccountMetaListInstruction({
                payer: poolCreator,
                mint: baseMint.address,
            })
        const bundledInstructions = insertAfterFirstInstruction(
            createPoolWithFirstBuyInstructions,
            [initMetaInstruction]
        )
        await sendTransaction(svm, bundledInstructions, poolCreator)

        const pool = await derivePool(config.address, baseMint.address)
        const poolState = await dbcClient.state.getPool(pool)
        expect(poolState).not.toBeNull()
        expect(await getCounterValue(svm, baseMint.address)).toBe(1)
        expectFirstSwapMinFee(poolState!, curveConfig, amountIn)
    })

    test('a JavaScript caller that omits the hook accounts gets a clear error', async () => {
        const { config } = await createTransferHookConfig()
        const baseMint = await generateKeyPairSigner()
        const message =
            'transferHookAccountsInfo and transferHookAccounts are required for a first buy bundled with pool creation'
        const buyer: TransactionSigner = poolCreator
        const firstBuy = {
            buyAmount: 1n,
            minimumAmountOut: 0n,
            referralTokenAccount: null,
        }

        await expect(
            dbcClient.creator.createPoolWithFirstBuyWithTransferHook({
                createPoolParam: {
                    baseMint,
                    config: config.address,
                    name: TOKEN_NAME,
                    symbol: TOKEN_SYMBOL,
                    uri: TOKEN_URI,
                    payer: poolCreator,
                    poolCreator,
                },
                firstBuyParam: {
                    buyer,
                    ...firstBuy,
                } as FirstBuyWithTransferHookParams,
            })
        ).rejects.toThrow(message)

        await expect(
            dbcClient.partner.createConfigAndPoolWithFirstBuyWithTransferHook({
                config: await generateKeyPairSigner(),
                feeClaimer: partner.address,
                leftoverReceiver: partner.address,
                payer: poolCreator,
                quoteMint: NATIVE_MINT,
                transferHookProgram: TRANSFER_HOOK_COUNTER_PROGRAM_ID,
                ...buildTransferHookCurveConfig(),
                preCreatePoolParam: {
                    baseMint,
                    name: TOKEN_NAME,
                    symbol: TOKEN_SYMBOL,
                    uri: TOKEN_URI,
                    poolCreator,
                },
                firstBuyParam: {
                    buyer,
                    ...firstBuy,
                } as FirstBuyWithTransferHookParams,
            })
        ).rejects.toThrow(message)

        await expect(
            dbcClient.creator.createPoolWithFirstBuyWithTransferHook({
                createPoolParam: {
                    baseMint,
                    config: config.address,
                    name: TOKEN_NAME,
                    symbol: TOKEN_SYMBOL,
                    uri: TOKEN_URI,
                    payer: poolCreator,
                    poolCreator,
                },
                firstBuyParam: {
                    buyer: poolCreator,
                    ...firstBuy,
                    transferHookAccountsInfo: { slices: [] },
                    transferHookAccounts: [],
                },
            })
        ).rejects.toThrow(message)
    })

    test('createPoolWithTransferHook defaults to the config hook program and rejects another', async () => {
        const { config } = await createTransferHookConfig()
        const baseMint = await generateKeyPairSigner()
        const createPoolParam = {
            baseMint,
            config: config.address,
            name: TOKEN_NAME,
            symbol: TOKEN_SYMBOL,
            uri: TOKEN_URI,
            payer: poolCreator,
            poolCreator,
        }

        await expect(
            dbcClient.creator.createPoolWithTransferHook({
                ...createPoolParam,
                transferHookProgram: (await generateKeyPairSigner()).address,
            })
        ).rejects.toThrow('Transfer hook program does not match config')

        const { instructions } =
            await dbcClient.creator.createPoolWithTransferHook(createPoolParam)
        await sendTransaction(svm, instructions, poolCreator)

        const mintInfo = await fetchMint(rpc, baseMint.address)
        expect(getTransferHook(mintInfo)!.programId).toBe(
            TRANSFER_HOOK_COUNTER_PROGRAM_ID
        )
    })
})

function buildTransferHookCurveConfig(options?: {
    enableFirstSwapWithMinFee?: boolean
}): ConfigParameters {
    return {
        ...buildTestCurveConfig(),
        tokenType: TokenType.Token2022,
        enableFirstSwapWithMinFee: options?.enableFirstSwapWithMinFee ?? false,
    }
}

async function createTransferHookConfig(options?: {
    enableFirstSwapWithMinFee?: boolean
}) {
    const config = await generateKeyPairSigner()
    const curveConfig = buildTransferHookCurveConfig(options)
    const { instructions } = await new DynamicBondingCurveClient(
        rpc
    ).partner.createConfigWithTransferHook({
        config,
        feeClaimer: partner.address,
        leftoverReceiver: partner.address,
        payer: partner,
        quoteMint: NATIVE_MINT,
        transferHookProgram: TRANSFER_HOOK_COUNTER_PROGRAM_ID,
        ...curveConfig,
    })

    await sendTransaction(svm, instructions, partner)

    return { config, curveConfig }
}

async function createTransferHookPool(
    config: Address,
    baseMint: KeyPairSigner
) {
    const { instructions } = await new DynamicBondingCurveClient(
        rpc
    ).creator.createPoolWithTransferHook({
        baseMint,
        config,
        name: TOKEN_NAME,
        symbol: TOKEN_SYMBOL,
        uri: TOKEN_URI,
        payer: poolCreator,
        poolCreator,
        transferHookProgram: TRANSFER_HOOK_COUNTER_PROGRAM_ID,
    })

    await sendTransaction(svm, instructions, poolCreator)
}

async function createPoolAndHookAccounts() {
    const { config } = await createTransferHookConfig()
    const baseMint = await generateKeyPairSigner()
    await createTransferHookPool(config.address, baseMint)
    const initMetaInstruction = await initializeExtraAccountMetaListInstruction(
        {
            payer: poolCreator,
            mint: baseMint.address,
        }
    )

    await sendTransaction(svm, [initMetaInstruction], poolCreator)

    return {
        config,
        baseMint,
        pool: await derivePool(config.address, baseMint.address),
    }
}

async function useDestinationOwnerHookAccount(mint: Address) {
    const list = await deriveExtraAccountMetaList(mint)
    const current = svm.getAccount(list)
    if (!current.exists) throw new Error('extra account meta list not found')
    svm.setAccount({
        ...current,
        data: new Uint8Array(
            getExtraAccountMetasEncoder().encode([
                {
                    config: {
                        __kind: 'ProgramPda',
                        seeds: [
                            {
                                __kind: 'Literal',
                                bytes: new TextEncoder().encode('record'),
                            },
                            {
                                __kind: 'AccountData',
                                accountIndex: 2,
                                dataIndex: 32,
                                length: 32,
                            },
                        ],
                    },
                    isSigner: false,
                    isWritable: false,
                },
            ])
        ),
    })
}

async function deriveRecordAccount(wallet: Address): Promise<Address> {
    const [record] = await getProgramDerivedAddress({
        programAddress: TRANSFER_HOOK_COUNTER_PROGRAM_ID,
        seeds: ['record', getAddressEncoder().encode(wallet)],
    })
    return record
}

function derivePool(config: Address, baseMint: Address): Promise<Address> {
    return deriveDbcPoolAddress(NATIVE_MINT, baseMint, config)
}

function getSwapInstruction(instructions: readonly Instruction[]): Instruction {
    return instructions.find(
        (instruction) =>
            instruction.programAddress === DYNAMIC_BONDING_CURVE_PROGRAM_ID
    )!
}

function getTransferHook(mint: Account<Mint>) {
    return unwrapOption(mint.data.extensions)?.find(
        (extension) => extension.__kind === 'TransferHook'
    )
}

function insertAfterFirstInstruction(
    instructions: readonly Instruction[],
    inserted: Instruction[]
): Instruction[] {
    const [firstInstruction, ...remainingInstructions] = instructions
    return [firstInstruction, ...inserted, ...remainingInstructions]
}

function expectFirstSwapMinFee(
    poolState: VirtualPool,
    curveConfig: ConfigParameters,
    amountIn: bigint
) {
    const quote = (eligibleForFirstSwapWithMinFee: boolean) =>
        dbcClient.pool.getQuoteFromInputAmount({
            config: curveConfig,
            swapBaseForQuote: false,
            amountIn,
            eligibleForFirstSwapWithMinFee,
        })
    const totalFee = (result: SwapQuote2Result) =>
        result.tradingFee + result.protocolFee + result.referralFee
    const { metrics } = poolState.poolState

    expect(metrics.totalProtocolQuoteFee + metrics.totalTradingQuoteFee).toBe(
        totalFee(quote(true))
    )
    expect(totalFee(quote(true)) < totalFee(quote(false))).toBe(true)
}
