import { generateKeyPairSigner, type Address } from '@solana/kit'
import {
    findAssociatedTokenPda,
    TOKEN_PROGRAM_ADDRESS,
} from '@solana-program/token-2022'
import { expect, test } from 'vitest'
import {
    getMigrateMeteoraDammClaimLpTokenInstructionAsync,
    getMigrateMeteoraDammLockLpTokenInstructionAsync,
    parseMigrateMeteoraDammClaimLpTokenInstruction,
    parseMigrateMeteoraDammLockLpTokenInstruction,
} from '../src'

test('the DAMM v1 LP token builders derive the token accounts of the LP mint', async () => {
    const [
        virtualPool,
        migrationMetadata,
        lpMint,
        owner,
        sender,
        pool,
        lockEscrow,
        escrowVault,
        aVault,
        bVault,
        aVaultLp,
        bVaultLp,
        aVaultLpMint,
        bVaultLpMint,
    ] = await Promise.all(Array.from({ length: 14 }, generateKeyPairSigner))
    const lpTokenAccount = async (owner: Address) => {
        const [tokenAccount] = await findAssociatedTokenPda({
            mint: lpMint.address,
            owner,
            tokenProgram: TOKEN_PROGRAM_ADDRESS,
        })
        return tokenAccount
    }

    const claim = parseMigrateMeteoraDammClaimLpTokenInstruction(
        await getMigrateMeteoraDammClaimLpTokenInstructionAsync({
            virtualPool: virtualPool.address,
            migrationMetadata: migrationMetadata.address,
            lpMint: lpMint.address,
            owner: owner.address,
            sender,
        })
    )
    expect(claim.accounts.sourceToken.address).toBe(
        await lpTokenAccount(claim.accounts.poolAuthority.address)
    )
    expect(claim.accounts.destinationToken.address).toBe(
        await lpTokenAccount(owner.address)
    )

    const lock = parseMigrateMeteoraDammLockLpTokenInstruction(
        await getMigrateMeteoraDammLockLpTokenInstructionAsync({
            virtualPool: virtualPool.address,
            migrationMetadata: migrationMetadata.address,
            pool: pool.address,
            lpMint: lpMint.address,
            lockEscrow: lockEscrow.address,
            owner: owner.address,
            escrowVault: escrowVault.address,
            aVault: aVault.address,
            bVault: bVault.address,
            aVaultLp: aVaultLp.address,
            bVaultLp: bVaultLp.address,
            aVaultLpMint: aVaultLpMint.address,
            bVaultLpMint: bVaultLpMint.address,
        })
    )
    expect(lock.accounts.sourceTokens.address).toBe(
        await lpTokenAccount(lock.accounts.poolAuthority.address)
    )
})
