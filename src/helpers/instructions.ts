import type {
    AccountMeta,
    Address,
    Instruction,
    TransactionSigner,
} from '@solana/kit'
import { getCreateLockEscrowInstruction } from '../generated/damm-v1'
import { getInitializeInstruction } from '../generated/dynamic-vault'
import type { deriveVaultPdas } from './pda'

/** The instruction that initializes the permissionless dynamic vault of a mint at its derived addresses. */
export function createInitializePermissionlessDynamicVaultIx(
    mint: Address,
    pdas: Awaited<ReturnType<typeof deriveVaultPdas>>,
    payer: TransactionSigner
): Instruction {
    return getInitializeInstruction({
        vault: pdas.vaultPda,
        tokenVault: pdas.tokenVaultPda,
        tokenMint: mint,
        lpMint: pdas.lpMintPda,
        payer,
    })
}

/** The DAMM v1 instruction that creates a lock escrow for an owner. */
export function createLockEscrowIx(
    payer: TransactionSigner,
    pool: Address,
    lpMint: Address,
    escrowOwner: Address,
    lockEscrowKey: Address
): Instruction {
    return getCreateLockEscrowInstruction({
        pool,
        lpMint,
        owner: escrowOwner,
        lockEscrow: lockEscrowKey,
        payer,
    })
}

/** The instruction with `remainingAccounts` after the accounts it names. */
export function withRemainingAccounts(
    instruction: Instruction,
    remainingAccounts: readonly AccountMeta[]
): Instruction {
    return {
        ...instruction,
        accounts: [...(instruction.accounts ?? []), ...remainingAccounts],
    }
}
