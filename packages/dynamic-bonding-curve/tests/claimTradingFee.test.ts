import {
    createAddressWithSeed,
    generateKeyPairSigner,
    isSignerRole,
    type Address,
    type Instruction,
    type KeyPairSigner,
    type TransactionSigner,
} from '@solana/kit'
import {
    getCreateAssociatedTokenIdempotentInstruction,
    getSyncNativeInstruction,
    getTokenSize,
    TOKEN_PROGRAM_ADDRESS,
} from '@solana-program/token-2022'
import { getTransferSolInstruction } from '@solana-program/system'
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
    U64_MAX,
} from '../src'

const LAMPORTS_PER_SIGNATURE = 5000n

describe('claim trading fees', { timeout: 60000 }, () => {
    let svm: LiteSVM
    let partner: KeyPairSigner
    let poolCreator: KeyPairSigner
    let dbcClient: DynamicBondingCurveClient
    let config: KeyPairSigner
    let pool: Address
    let baseMint: KeyPairSigner

    /** A claim to a new receiver closes a temporary wSOL account into it, so the receiver also gets that account's rent. */
    function tokenAccountRent(): bigint {
        return svm.minimumBalanceForRentExemption(BigInt(getTokenSize()))
    }

    function balanceOf(address: Address): bigint {
        return svm.getBalance(address) ?? 0n
    }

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

        const curveConfig = buildTestCurveConfig({
            creatorTradingFeePercentage: 50,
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

        const createPoolParam = {
            baseMint,
            config: config.address,
            name: 'TEST',
            symbol: 'TEST',
            uri: 'https://ipfs.io/ipfs/QmdcU6CRSNr6qYmyQAGjvFyZajEs9W1GH51rddCFw7S6p2',
            payer: poolCreator,
            poolCreator,
        }

        const { instructions: bundledInstructions } =
            await dbcClient.creator.createPoolWithPartnerAndCreatorFirstBuy({
                createPoolParam,
                partnerFirstBuyParam: {
                    partner,
                    receiver: partner.address,
                    buyAmount: 1_000_000_000n,
                    minimumAmountOut: 0n,
                    referralTokenAccount: null,
                },
            })
        await sendTransaction(svm, bundledInstructions, poolCreator)

        const virtualPool = await dbcClient.state.getPool(pool)
        expect(virtualPool).not.toBeNull()
        expect(virtualPool!.poolState.partnerQuoteFee > 0n).toBe(true)
        expect(virtualPool!.poolState.creatorQuoteFee > 0n).toBe(true)
    })

    async function unclaimedFees() {
        const { poolState } = (await dbcClient.state.getPool(pool))!
        return {
            partner: poolState.partnerQuoteFee,
            creator: poolState.creatorQuoteFee,
        }
    }

    function transactionFee(
        instructions: readonly Instruction[],
        payer: TransactionSigner
    ): bigint {
        const signers = new Set([payer.address])
        for (const instruction of instructions) {
            for (const account of instruction.accounts ?? []) {
                if (isSignerRole(account.role)) {
                    signers.add(account.address)
                }
            }
        }
        return BigInt(signers.size) * LAMPORTS_PER_SIGNATURE
    }

    test('claimPartnerTradingFee pays the partner share to the feeClaimer by default', async () => {
        const before = await unclaimedFees()
        const balanceBefore = balanceOf(partner.address)

        const { instructions } = await dbcClient.partner.claimPartnerTradingFee(
            {
                feeClaimer: partner,
                payer: partner,
                pool,
                maxBaseAmount: 0n,
                maxQuoteAmount: U64_MAX,
            }
        )
        await sendTransaction(svm, instructions, partner)

        const balanceAfter = balanceOf(partner.address)
        expect(balanceAfter - balanceBefore).toBe(
            before.partner - transactionFee(instructions, partner)
        )
        expect((await unclaimedFees()).partner).toBe(0n)
        expect((await unclaimedFees()).creator).toBe(before.creator)
    })

    test.each([
        'claimPartnerTradingFee',
        'claimPartnerTradingFeeToReceiver',
        'claimPartnerTradingFee2',
    ] as const)(
        '%s sends the whole partner share to a distinct receiver',
        async (method) => {
            const receiver = await generateKeyPairSigner()
            const before = await unclaimedFees()

            const { instructions } = await dbcClient.partner[method]({
                feeClaimer: partner,
                payer: partner,
                pool,
                maxBaseAmount: 0n,
                maxQuoteAmount: U64_MAX,
                receiver: receiver.address,
            })
            await sendTransaction(svm, instructions, partner)

            expect(balanceOf(receiver.address)).toBe(
                before.partner + tokenAccountRent()
            )
            const after = await unclaimedFees()
            expect(after.partner).toBe(0n)
            expect(after.creator).toBe(before.creator)
        }
    )

    test('claimPartnerTradingFee honours maxQuoteAmount and leaves the rest unclaimed', async () => {
        const receiver = await generateKeyPairSigner()
        const before = await unclaimedFees()
        const maxQuoteAmount = before.partner / 2n

        const { instructions } = await dbcClient.partner.claimPartnerTradingFee(
            {
                feeClaimer: partner,
                payer: partner,
                pool,
                maxBaseAmount: 0n,
                maxQuoteAmount: maxQuoteAmount,
                receiver: receiver.address,
            }
        )
        await sendTransaction(svm, instructions, partner)

        expect(balanceOf(receiver.address)).toBe(
            maxQuoteAmount + tokenAccountRent()
        )
        expect((await unclaimedFees()).partner).toBe(
            before.partner - maxQuoteAmount
        )
    })

    test('a SOL fee claim to another receiver pays it in SOL and leaves the claimer wSOL alone', async () => {
        const receiver = await generateKeyPairSigner()
        const before = await unclaimedFees()
        const claimerAta = await associatedTokenAddress(
            NATIVE_MINT,
            partner.address
        )
        const heldWsol = 5_000_000
        await sendTransaction(
            svm,
            [
                getCreateAssociatedTokenIdempotentInstruction({
                    payer: partner,
                    ata: claimerAta,
                    owner: partner.address,
                    mint: NATIVE_MINT,
                    tokenProgram: TOKEN_PROGRAM_ADDRESS,
                }),
                getTransferSolInstruction({
                    source: partner,
                    destination: claimerAta,
                    amount: heldWsol,
                }),
                getSyncNativeInstruction(
                    { account: claimerAta },
                    { programAddress: TOKEN_PROGRAM_ADDRESS }
                ),
            ],
            partner
        )

        const { instructions } = await dbcClient.partner.claimPartnerTradingFee(
            {
                feeClaimer: partner,
                payer: partner,
                pool,
                maxBaseAmount: 0n,
                maxQuoteAmount: U64_MAX,
                receiver: receiver.address,
            }
        )
        await sendTransaction(svm, instructions, partner)

        expect(getTokenAmount(svm, claimerAta)).toBe(BigInt(heldWsol))
        expect(balanceOf(receiver.address)).toBe(
            before.partner + tokenAccountRent()
        )
    })

    test('a SOL fee claim succeeds after someone sends lamports to the temporary wSOL account', async () => {
        const temporaryWsol = await createAddressWithSeed({
            baseAddress: partner.address,
            seed: 'dbc-claim-wsol',
            programAddress: TOKEN_PROGRAM_ADDRESS,
        })
        const donation = svm.minimumBalanceForRentExemption(0n)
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

        const receiver = await generateKeyPairSigner()
        const before = await unclaimedFees()
        const { instructions } = await dbcClient.partner.claimPartnerTradingFee(
            {
                feeClaimer: partner,
                payer: partner,
                pool,
                maxBaseAmount: 0n,
                maxQuoteAmount: U64_MAX,
                receiver: receiver.address,
            }
        )
        await sendTransaction(svm, instructions, partner)

        expect(balanceOf(receiver.address)).toBe(
            before.partner + tokenAccountRent() + donation
        )
    })

    test('claimCreatorTradingFee pays the creator share to the creator, who funds the new base token account', async () => {
        const before = await unclaimedFees()
        const balanceBefore = balanceOf(poolCreator.address)

        const { instructions } = await dbcClient.creator.claimCreatorTradingFee(
            {
                creator: poolCreator,
                payer: poolCreator,
                pool,
                maxBaseAmount: 0n,
                maxQuoteAmount: U64_MAX,
            }
        )
        await sendTransaction(svm, instructions, poolCreator)

        const balanceAfter = balanceOf(poolCreator.address)
        expect(balanceAfter - balanceBefore).toBe(
            before.creator -
                transactionFee(instructions, poolCreator) -
                tokenAccountRent()
        )
        const after = await unclaimedFees()
        expect(after.creator).toBe(0n)
        expect(after.partner).toBe(before.partner)
    })

    test.each([
        'claimCreatorTradingFeeToReceiver',
        'claimCreatorTradingFee2',
    ] as const)(
        '%s sends the whole creator share to a distinct receiver',
        async (method) => {
            const receiver = await generateKeyPairSigner()
            const before = await unclaimedFees()

            const { instructions } = await dbcClient.creator[method]({
                creator: poolCreator,
                payer: poolCreator,
                pool,
                maxBaseAmount: 0n,
                maxQuoteAmount: U64_MAX,
                receiver: receiver.address,
            })
            await sendTransaction(svm, instructions, poolCreator)

            expect(balanceOf(receiver.address)).toBe(
                before.creator + tokenAccountRent()
            )
            const after = await unclaimedFees()
            expect(after.creator).toBe(0n)
            expect(after.partner).toBe(before.partner)
        }
    )
})
