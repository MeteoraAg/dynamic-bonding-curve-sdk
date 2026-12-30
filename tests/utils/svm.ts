import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
    appendTransactionMessageInstructions,
    createTransactionMessage,
    generateKeyPairSigner,
    lamports,
    pipe,
    setTransactionMessageComputeUnitLimit,
    setTransactionMessageFeePayerSigner,
    setTransactionMessageLifetimeUsingBlockhash,
    setTransactionMessageLoadedAccountsDataSizeLimit,
    signTransactionMessageWithSigners,
    type Instruction,
    type KeyPairSigner,
    type TransactionSigner,
} from '@solana/kit'
import {
    FailedTransactionMetadata,
    LiteSVM,
    type TransactionMetadata,
} from 'litesvm'
import {
    DAMM_V1_PROGRAM_ID,
    DAMM_V2_PROGRAM_ID,
    DYNAMIC_BONDING_CURVE_PROGRAM_ID,
    LOCKER_PROGRAM_ID,
    METAPLEX_PROGRAM_ID,
    VAULT_PROGRAM_ID,
} from '../../src'
import { TRANSFER_HOOK_COUNTER_PROGRAM_ID } from './transferHookCounter'

const utilsDir = path.dirname(fileURLToPath(import.meta.url))
const LAMPORTS_PER_SOL = 1_000_000_000n
const INITIAL_UNIX_TIMESTAMP = 1_700_000_000n

export function initializeSVM(): LiteSVM {
    const svm = new LiteSVM()
    // LiteSVM starts at timestamp 0, where a swap against a fresh pool fails with MathOverflow
    const clock = svm.getClock()
    clock.unixTimestamp = INITIAL_UNIX_TIMESTAMP
    svm.setClock(clock)
    for (const [programId, fixture] of [
        [DYNAMIC_BONDING_CURVE_PROGRAM_ID, 'dynamic_bonding_curve.so'],
        [DAMM_V2_PROGRAM_ID, 'cp_amm.so'],
        [DAMM_V1_PROGRAM_ID, 'amm.so'],
        [LOCKER_PROGRAM_ID, 'locker.so'],
        [METAPLEX_PROGRAM_ID, 'metaplex.so'],
        [VAULT_PROGRAM_ID, 'mercurial_vault.so'],
        [TRANSFER_HOOK_COUNTER_PROGRAM_ID, 'transfer_hook_counter.so'],
    ] as const) {
        svm.addProgramFromFile(
            programId,
            path.resolve(utilsDir, `../fixtures/${fixture}`)
        )
    }
    return svm
}

export async function createAndFundWallet(
    svm: LiteSVM
): Promise<KeyPairSigner> {
    const wallet = await generateKeyPairSigner()
    svm.airdrop(wallet.address, lamports(1000n * LAMPORTS_PER_SOL))
    return wallet
}

/**
 * Sends `instructions` as one v1 transaction, signed by `payer` and by every
 * signer the instructions carry.
 */
export async function sendTransaction(
    svm: LiteSVM,
    instructions: readonly Instruction[],
    payer: TransactionSigner
): Promise<TransactionMetadata> {
    const message = pipe(
        createTransactionMessage({ version: 1 }),
        (m) => setTransactionMessageFeePayerSigner(payer, m),
        (m) =>
            setTransactionMessageLifetimeUsingBlockhash(
                { blockhash: svm.latestBlockhash(), lastValidBlockHeight: 0n },
                m
            ),
        (m) => setTransactionMessageComputeUnitLimit(1_400_000, m),
        (m) =>
            setTransactionMessageLoadedAccountsDataSizeLimit(
                64 * 1024 * 1024,
                m
            ),
        (m) => appendTransactionMessageInstructions(instructions, m)
    )
    const result = svm.sendTransaction(
        await signTransactionMessageWithSigners(message)
    )
    svm.expireBlockhash()

    if (result instanceof FailedTransactionMetadata) {
        throw new Error(result.meta().prettyLogs())
    }
    return result
}
