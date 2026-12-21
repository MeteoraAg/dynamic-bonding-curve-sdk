import {
    createAddressWithSeed,
    generateKeyPairSigner,
    isSignerRole,
    type Address,
    type Instruction,
    type KeyPairSigner,
} from '@solana/kit'
import { getTransferSolInstruction } from '@solana-program/system'
import { getTokenSize, TOKEN_PROGRAM_ADDRESS } from '@solana-program/token-2022'
import type { LiteSVM } from 'litesvm'
import { test, describe, beforeEach, expect } from 'vitest'
import { buildTestCurveConfig, fundSol } from './utils/common'
import { createSvmRpc } from './utils/rpc'
import { initializeSVM, sendTransaction } from './utils/svm'
import {
    associatedTokenAddress,
    createNativeMint,
    getTokenAmount,
} from './utils/token'
import {
    deriveDbcPoolAddress,
    DynamicBondingCurveClient,
    NATIVE_MINT,
    SwapMode,
} from '../src'

describe('swap receiver Tests', { timeout: 60000 }, () => {
    let svm: LiteSVM
    let partner: KeyPairSigner
    let user: KeyPairSigner
    let receiver: KeyPairSigner
    let poolCreator: KeyPairSigner
    let dbcClient: DynamicBondingCurveClient
    let config: KeyPairSigner
    let pool: Address
    let baseMint: KeyPairSigner

    beforeEach(async () => {
        svm = initializeSVM()
        createNativeMint(svm)
        partner = await generateKeyPairSigner()
        user = await generateKeyPairSigner()
        receiver = await generateKeyPairSigner()
        poolCreator = await generateKeyPairSigner()
        config = await generateKeyPairSigner()
        baseMint = await generateKeyPairSigner()

        for (const account of [partner, user, poolCreator]) {
            fundSol(svm, account.address)
        }

        dbcClient = new DynamicBondingCurveClient(createSvmRpc(svm))

        const { instructions: createConfigInstructions } =
            await dbcClient.partner.createConfig({
                config,
                feeClaimer: partner.address,
                leftoverReceiver: partner.address,
                payer: partner,
                quoteMint: NATIVE_MINT,
                ...buildTestCurveConfig(),
            })
        await sendTransaction(svm, createConfigInstructions, partner)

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

    function baseTokenAccount(owner: Address) {
        return associatedTokenAddress(
            baseMint.address,
            owner,
            TOKEN_PROGRAM_ADDRESS
        )
    }

    function expectOnlyUserSigns(instructions: readonly Instruction[]) {
        for (const instruction of instructions) {
            for (const account of instruction.accounts ?? []) {
                if (isSignerRole(account.role)) {
                    expect(account.address).toBe(user.address)
                }
            }
        }
    }

    async function expectBuyReachedReceiver(
        instructions: readonly Instruction[]
    ) {
        expectOnlyUserSigns(instructions)
        await sendTransaction(svm, instructions, user)

        const receiverAccount = await baseTokenAccount(receiver.address)
        expect(getTokenAmount(svm, receiverAccount) > 0n).toBe(true)
        expect(
            svm.getAccount(await baseTokenAccount(user.address)).exists
        ).toBe(false)
        expect(svm.getAccount(receiver.address).exists).toBe(false)
    }

    test('swap buy sends the output to the receiver', async () => {
        const { instructions } = await dbcClient.pool.swap({
            owner: user,
            pool,
            amountIn: 1_000_000_000n,
            minimumAmountOut: 1n,
            swapBaseForQuote: false,
            referralTokenAccount: null,
            receiver: receiver.address,
        })

        await expectBuyReachedReceiver(instructions)
    })

    test('swap2 ExactIn buy sends the output to the receiver', async () => {
        const { instructions } = await dbcClient.pool.swap2({
            swapMode: SwapMode.ExactIn,
            owner: user,
            pool,
            amountIn: 1_000_000_000n,
            minimumAmountOut: 1n,
            swapBaseForQuote: false,
            referralTokenAccount: null,
            receiver: receiver.address,
        })

        await expectBuyReachedReceiver(instructions)
    })

    test('swap2 ExactOut buy sends the exact output to the receiver', async () => {
        const amountOut = 1_000_000n
        const { instructions } = await dbcClient.pool.swap2({
            swapMode: SwapMode.ExactOut,
            owner: user,
            pool,
            amountOut,
            maximumAmountIn: 1_000_000_000n,
            swapBaseForQuote: false,
            referralTokenAccount: null,
            receiver: receiver.address,
        })
        await sendTransaction(svm, instructions, user)

        expect(
            getTokenAmount(svm, await baseTokenAccount(receiver.address))
        ).toBe(amountOut)
    })

    async function sellToReceiver(donation = 0n) {
        const { instructions: buyInstructions } = await dbcClient.pool.swap2({
            swapMode: SwapMode.ExactIn,
            owner: user,
            pool,
            amountIn: 1_000_000_000n,
            minimumAmountOut: 1n,
            swapBaseForQuote: false,
            referralTokenAccount: null,
        })
        await sendTransaction(svm, buyInstructions, user)

        const userBaseAccount = await baseTokenAccount(user.address)
        const held = getTokenAmount(svm, userBaseAccount)
        const sold = held / 2n
        const userWrappedSol = await associatedTokenAddress(
            NATIVE_MINT,
            user.address,
            TOKEN_PROGRAM_ADDRESS
        )
        expect(svm.getAccount(userWrappedSol).exists).toBe(false)

        const temporaryWsol = await createAddressWithSeed({
            baseAddress: user.address,
            seed: 'dbc-swap-wsol',
            programAddress: TOKEN_PROGRAM_ADDRESS,
        })
        if (donation > 0n) {
            await sendTransaction(
                svm,
                [
                    getTransferSolInstruction({
                        source: poolCreator,
                        destination: temporaryWsol,
                        amount: donation,
                    }),
                ],
                poolCreator
            )
        }

        const poolState = await dbcClient.state.getPool(pool)
        const quoteVault = poolState!.poolState.quoteVault
        const vaultBefore = getTokenAmount(svm, quoteVault)
        const receiverBefore = svm.getBalance(receiver.address) ?? 0n

        const { instructions } = await dbcClient.pool.swap2({
            swapMode: SwapMode.ExactIn,
            owner: user,
            pool,
            amountIn: sold,
            minimumAmountOut: 1n,
            swapBaseForQuote: true,
            referralTokenAccount: null,
            receiver: receiver.address,
        })
        expectOnlyUserSigns(instructions)
        await sendTransaction(svm, instructions, user)

        const rent = svm.minimumBalanceForRentExemption(BigInt(getTokenSize()))
        const output = vaultBefore - getTokenAmount(svm, quoteVault)
        expect((svm.getBalance(receiver.address) ?? 0n) - receiverBefore).toBe(
            output + rent + donation
        )
        expect(getTokenAmount(svm, userBaseAccount)).toBe(held - sold)
        const receiverWrappedSol = await associatedTokenAddress(
            NATIVE_MINT,
            receiver.address,
            TOKEN_PROGRAM_ADDRESS
        )
        expect(svm.getAccount(receiverWrappedSol).exists).toBe(false)
        expect(svm.getAccount(temporaryWsol).exists).toBe(false)
        expect(svm.getAccount(userWrappedSol).exists).toBe(false)
    }

    test('swap2 sell sends the SOL output to the receiver as SOL', async () => {
        await sellToReceiver()
    })

    test('swap2 sell to a receiver succeeds after someone sends lamports to the temporary wSOL account', async () => {
        await sellToReceiver(svm.minimumBalanceForRentExemption(0n))
    })

    test('a receiver equal to the owner builds the same instructions as no receiver', async () => {
        const params = {
            swapMode: SwapMode.ExactIn,
            owner: user,
            pool,
            amountIn: 1_000_000_000n,
            minimumAmountOut: 1n,
            swapBaseForQuote: false,
            referralTokenAccount: null,
        } as const

        const [withoutReceiver, withReceiver] = await Promise.all([
            dbcClient.pool.swap2(params),
            dbcClient.pool.swap2({ ...params, receiver: user.address }),
        ])

        expect(withReceiver.instructions.length).toBe(
            withoutReceiver.instructions.length
        )
        withoutReceiver.instructions.forEach((instruction, index) => {
            const other = withReceiver.instructions[index]
            expect(other.programAddress).toBe(instruction.programAddress)
            expect(
                (other.accounts ?? []).map(({ address, role }) => ({
                    address,
                    role,
                }))
            ).toEqual(
                (instruction.accounts ?? []).map(({ address, role }) => ({
                    address,
                    role,
                }))
            )
            expect(Array.from(other.data ?? [])).toEqual(
                Array.from(instruction.data ?? [])
            )
        })
    })
})
