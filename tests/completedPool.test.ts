import {
    generateKeyPairSigner,
    type Address,
    type KeyPairSigner,
} from '@solana/kit'
import type { LiteSVM } from 'litesvm'
import { beforeEach, describe, expect, test } from 'vitest'
import {
    buildCurveWithMarketCap,
    deriveBaseKeyForLocker,
    deriveDbcPoolAddress,
    deriveDbcPoolAuthority,
    deriveLockerEscrowAddress,
    DynamicBondingCurveClient,
    getMigrationQuoteAmountFromThreshold,
    MigrationFeeOption,
    MigrationOption,
    NATIVE_MINT,
    SwapMode,
} from '../src'
import { fundSol } from './utils/common'
import { curveBaseParams } from './utils/curve'
import { createSvmRpc } from './utils/rpc'
import { initializeSVM, sendTransaction } from './utils/svm'
import {
    associatedTokenAddress,
    createNativeMint,
    getOrCreateAssociatedTokenAccount,
    getTokenAmount,
} from './utils/token'
import { createDammV2MigrationConfig } from './utils/tokenBadgeFlow'

const curveConfig = buildCurveWithMarketCap({
    ...curveBaseParams({
        token: { leftover: 1_000 },
        migration: {
            migrationOption: MigrationOption.MET_DAMM_V2,
            migrationFeeOption: MigrationFeeOption.FixedBps25,
            migrationFee: { feePercentage: 10, creatorFeePercentage: 30 },
        },
        lockedVesting: {
            totalLockedVestingAmount: 100_000_000,
            numberOfVestingPeriod: 10,
            cliffUnlockAmount: 0,
            totalVestingDuration: 1000,
            cliffDurationFromMigrationTime: 0,
        },
    }),
    initialMarketCap: 30,
    migrationMarketCap: 300,
})

describe('a pool that reached its migration threshold', () => {
    let svm: LiteSVM
    let client: DynamicBondingCurveClient
    let payer: KeyPairSigner
    let launcher: KeyPairSigner
    let leftoverReceiver: Address
    let baseMint: KeyPairSigner
    let pool: Address

    beforeEach(async () => {
        svm = initializeSVM()
        createNativeMint(svm)
        client = new DynamicBondingCurveClient(createSvmRpc(svm))
        payer = await generateKeyPairSigner()
        launcher = await generateKeyPairSigner()
        leftoverReceiver = (await generateKeyPairSigner()).address
        baseMint = await generateKeyPairSigner()
        fundSol(svm, payer.address, 1000n)
        fundSol(svm, launcher.address)
        // the locker and the migration charge their rent to the pool authority
        fundSol(svm, await deriveDbcPoolAuthority())

        const config = await generateKeyPairSigner()
        const { instructions: createInstructions } =
            await client.partner.createConfigAndPool({
                ...curveConfig,
                config,
                feeClaimer: launcher.address,
                leftoverReceiver,
                quoteMint: NATIVE_MINT,
                payer,
                preCreatePoolParam: {
                    baseMint,
                    name: 'TEST',
                    symbol: 'TEST',
                    uri: 'https://example.com/token.json',
                    poolCreator: launcher,
                },
            })
        await sendTransaction(svm, createInstructions, payer)
        pool = await deriveDbcPoolAddress(
            NATIVE_MINT,
            baseMint.address,
            config.address
        )

        const { instructions: buyInstructions } = await client.pool.swap2({
            owner: payer,
            pool,
            swapBaseForQuote: false,
            swapMode: SwapMode.PartialFill,
            amountIn: 500_000_000_000n,
            minimumAmountOut: 0n,
            referralTokenAccount: null,
        })
        await sendTransaction(svm, buyInstructions, payer)
    })

    test.each([false, true])(
        'one transaction withdraws the SOL surplus and migration fee of a partner who is also the creator (wrapped SOL account exists: %s)',
        async (hasWrappedSolAccount) => {
            let wrappedSolRent = 0n
            if (hasWrappedSolAccount) {
                const account = await getOrCreateAssociatedTokenAccount(
                    svm,
                    payer,
                    NATIVE_MINT,
                    launcher.address
                )
                wrappedSolRent = svm.getBalance(account)!
            }
            const surplus = await client.state.getPoolSurplus(pool)
            const { migrationQuoteThreshold } = curveConfig
            const migrationFee =
                migrationQuoteThreshold -
                getMigrationQuoteAmountFromThreshold(
                    migrationQuoteThreshold,
                    curveConfig.migrationFee.feePercentage
                )
            const balanceBefore = svm.getBalance(launcher.address)!

            const withdrawals = await Promise.all([
                client.partner.partnerWithdrawSurplus({
                    pool,
                    feeClaimer: launcher,
                }),
                client.creator.creatorWithdrawSurplus({
                    pool,
                    creator: launcher,
                }),
                client.partner.partnerWithdrawMigrationFee({
                    pool,
                    sender: launcher,
                }),
                client.creator.creatorWithdrawMigrationFee({
                    pool,
                    sender: launcher,
                }),
            ])
            await sendTransaction(
                svm,
                withdrawals.flatMap(({ instructions }) => instructions),
                payer
            )

            expect(svm.getBalance(launcher.address)! - balanceBefore).toBe(
                surplus.partner +
                    surplus.creator +
                    migrationFee +
                    wrappedSolRent
            )
        }
    )

    test('locks the vesting, migrates to DAMM v2 and pays out the leftover', async () => {
        const { instructions: lockerInstructions } =
            await client.migration.createLocker({ pool, payer })
        await sendTransaction(svm, lockerInstructions, payer)
        const escrow = await deriveLockerEscrowAddress(
            await deriveBaseKeyForLocker(pool)
        )
        expect(
            getTokenAmount(
                svm,
                await associatedTokenAddress(baseMint.address, escrow)
            )
        ).toBe(100_000_000_000_000n)

        const { instructions: migrateInstructions } =
            await client.migration.migrateToDammV2({
                pool,
                payer,
                dammConfig: await createDammV2MigrationConfig(svm, payer),
            })
        await sendTransaction(svm, migrateInstructions, payer)
        const migratedPool = await client.state.getPool(pool)
        expect(migratedPool!.poolState.isMigrated).toBe(1)

        const { instructions: leftoverInstructions } =
            await client.migration.withdrawLeftover({ pool, payer })
        await sendTransaction(svm, leftoverInstructions, payer)
        expect(
            getTokenAmount(
                svm,
                await associatedTokenAddress(baseMint.address, leftoverReceiver)
            )
        ).toBeGreaterThanOrEqual(1_000_000_000n)
    })
})
