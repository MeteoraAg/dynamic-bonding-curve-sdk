import {
    AccountRole,
    addSignersToInstruction,
    fetchEncodedAccount,
    generateKeyPairSigner,
    upgradeRoleToSigner,
    type Address,
    type Instruction,
    type TransactionSigner,
} from '@solana/kit'
import { SYSTEM_PROGRAM_ADDRESS } from '@solana-program/system'
import {
    ASSOCIATED_TOKEN_PROGRAM_ADDRESS,
    fetchToken,
    getCreateAssociatedTokenIdempotentInstruction,
    TOKEN_2022_PROGRAM_ADDRESS,
    TOKEN_PROGRAM_ADDRESS,
} from '@solana-program/token-2022'
import { DynamicBondingCurveProgram } from './program'
import { getVaultDecoder } from '../generated/dynamic-vault'
import {
    getCreateLockerInstruction,
    getMigrateMeteoraDammClaimLpTokenInstruction,
    getMigrateMeteoraDammInstruction,
    getMigrateMeteoraDammLockLpTokenInstruction,
    getMigrationDammV2Instruction,
    getMigrationMeteoraDammCreateMetadataInstruction,
    getWithdrawLeftoverInstruction,
} from '../generated/dynamic-bonding-curve'
import {
    deriveBaseKeyForLocker,
    deriveDammV1MigrationMetadataAddress,
    deriveDammV2MigrationMetadataAddress,
    deriveDammV1PoolAddress,
    deriveDammV2EventAuthority,
    deriveDammV2PoolAddress,
    deriveLockerEscrowAddress,
    deriveMintMetadata,
    derivePositionAddress,
    derivePositionNftAccount,
    deriveVaultPdas,
    createInitializePermissionlessDynamicVaultIx,
    createLockEscrowIx,
    fetchMint,
    findAssociatedTokenAccount,
    getTokenProgram,
    getOrCreateATAs,
    deriveDammV2PoolAuthority,
    deriveDammV2TokenVaultAddress,
    deriveDammV1VaultLPAddress,
    deriveDammV1LpMintAddress,
    deriveDammV1LockEscrowAddress,
    deriveDammV1ProtocolFeeAddress,
    deriveLockerEventAuthority,
    withRemainingAccounts,
} from '../helpers'
import type {
    CreateDammV1MigrationMetadataParams,
    CreateLockerParams,
    DammLpTokenParams,
    MigrateToDammV1Params,
    MigrateToDammV2Params,
    MigrateToDammV2Response,
    PoolConfig,
    VirtualPool,
    WithdrawLeftoverParams,
} from '../types'
import {
    DAMM_V1_MIGRATION_FEE_ADDRESS,
    DAMM_V1_PROGRAM_ID,
    DAMM_V2_MIGRATION_FEE_ADDRESS,
    DAMM_V2_PROGRAM_ID,
    LOCKER_PROGRAM_ID,
    METAPLEX_PROGRAM_ID,
    VAULT_PROGRAM_ID,
} from '../constants'
import {
    calculateTransferFeeExcludedAmount,
    getEpochTransferFee,
    isZeroTransferFee,
} from '../math/transferFee'

/** The explicit DAMM config, or the one the pool config's migration fee option selects. */
function resolveDammConfig(
    dammConfig: Address | undefined,
    defaults: Address[],
    poolConfig: PoolConfig
): Address {
    const resolved = dammConfig ?? defaults[poolConfig.migrationFeeOption]
    if (!resolved) {
        throw new Error(
            `Migration fee option ${poolConfig.migrationFeeOption} has no default DAMM config, pass dammConfig`
        )
    }
    return resolved
}

/** Marks `address` as a signer of `instruction` and attaches `signer` when it is that address's. */
function withSigner(
    instruction: Instruction,
    address: Address,
    signer?: TransactionSigner
): Instruction {
    const marked = {
        ...instruction,
        accounts: instruction.accounts?.map((account) =>
            account.address === address
                ? { ...account, role: upgradeRoleToSigner(account.role) }
                : account
        ),
    }
    return signer ? addSignersToInstruction([signer], marked) : marked
}

export class MigrationService extends DynamicBondingCurveProgram {
    /** Build a transaction that creates the locker escrow for the pool's locked vesting tokens. */
    async createLocker(
        params: CreateLockerParams
    ): Promise<{ instructions: Instruction[] }> {
        const { pool, payer } = params
        const { virtualPool, poolConfigState } =
            await this.getPoolWithConfig(pool)
        const { baseMint } = virtualPool.poolState
        const base = await deriveBaseKeyForLocker(pool)
        const escrow = await deriveLockerEscrowAddress(base)
        const tokenProgram = getTokenProgram(poolConfigState.tokenType)
        const [{ poolAuthority }, escrowToken, lockerEventAuthority] =
            await Promise.all([
                this.programAccounts(),
                findAssociatedTokenAccount(baseMint, escrow, tokenProgram),
                deriveLockerEventAuthority(),
            ])

        return {
            instructions: [
                getCreateAssociatedTokenIdempotentInstruction({
                    payer,
                    ata: escrowToken,
                    owner: escrow,
                    mint: baseMint,
                    tokenProgram,
                }),
                getCreateLockerInstruction({
                    virtualPool: pool,
                    config: virtualPool.poolState.config,
                    poolAuthority,
                    baseVault: virtualPool.poolState.baseVault,
                    baseMint,
                    base,
                    creator: virtualPool.poolState.creator,
                    escrow,
                    escrowToken,
                    payer,
                    tokenProgram,
                    lockerProgram: LOCKER_PROGRAM_ID,
                    lockerEventAuthority,
                    systemProgram: SYSTEM_PROGRAM_ADDRESS,
                }),
            ],
        }
    }

    /** Whether withdraw_leftover would charge a base transfer fee, in which case leftoverReceiver must sign. */
    private async leftoverWithdrawalChargesTransferFee(
        virtualPool: VirtualPool,
        tokenBaseProgram: Address
    ): Promise<boolean> {
        if (tokenBaseProgram === TOKEN_PROGRAM_ADDRESS) {
            return false
        }

        const { poolState } = virtualPool
        const [baseMint, { epoch }, vault] = await Promise.all([
            fetchMint(this.rpc, poolState.baseMint),
            this.rpc.getEpochInfo().send(),
            fetchToken(this.rpc, poolState.baseVault),
        ])
        const transferFee = getEpochTransferFee(baseMint, epoch)
        if (isZeroTransferFee(transferFee)) {
            return false
        }

        const reserved =
            poolState.partnerBaseFee +
            poolState.protocolBaseFee +
            poolState.creatorBaseFee +
            poolState.protocolMigrationBaseFeeAmount
        const vaultAmount = vault.data.amount
        if (vaultAmount <= reserved) {
            return false
        }
        return (
            calculateTransferFeeExcludedAmount(
                transferFee,
                vaultAmount - reserved
            ).transferFee > 0n
        )
    }

    /**
     * Build a transaction that withdraws leftover base tokens after migration.
     * The leftover receiver signs when the transfer charges a fee: pass its
     * signer as `leftoverReceiver`. Without it the account is still marked as
     * a signer, for a signature added later.
     */
    async withdrawLeftover(
        params: WithdrawLeftoverParams
    ): Promise<{ instructions: Instruction[] }> {
        const { pool, payer } = params
        const { virtualPool, poolConfigState } =
            await this.getPoolWithConfig(pool)
        const tokenBaseProgram = getTokenProgram(poolConfigState.tokenType)
        const { leftoverReceiver } = poolConfigState

        const {
            addresses: [tokenBaseAccount],
            instructions: preInstructions,
        } = await getOrCreateATAs(this.rpc, payer, [
            {
                mint: virtualPool.poolState.baseMint,
                owner: leftoverReceiver,
                tokenProgram: tokenBaseProgram,
            },
        ])

        const instruction = getWithdrawLeftoverInstruction({
            ...(await this.programAccounts()),
            config: virtualPool.poolState.config,
            virtualPool: pool,
            tokenBaseAccount,
            baseVault: virtualPool.poolState.baseVault,
            baseMint: virtualPool.poolState.baseMint,
            leftoverReceiver,
            tokenBaseProgram,
        })
        const chargesTransferFee =
            await this.leftoverWithdrawalChargesTransferFee(
                virtualPool,
                tokenBaseProgram
            )
        return {
            instructions: [
                ...preInstructions,
                chargesTransferFee
                    ? withSigner(
                          instruction,
                          leftoverReceiver,
                          params.leftoverReceiver
                      )
                    : instruction,
            ],
        }
    }

    /**
     * Build a transaction that creates the metadata account for a migration to DAMM v1.
     *
     * @deprecated Only a migration to DAMM v1 needs this account.
     */
    async createDammV1MigrationMetadata(
        params: CreateDammV1MigrationMetadataParams
    ): Promise<{ instructions: Instruction[] }> {
        const { virtualPool, config, payer } = params
        const { eventAuthority, program } = await this.programAccounts()

        return {
            instructions: [
                getMigrationMeteoraDammCreateMetadataInstruction({
                    virtualPool,
                    config,
                    migrationMetadata:
                        await deriveDammV1MigrationMetadataAddress(virtualPool),
                    payer,
                    systemProgram: SYSTEM_PROGRAM_ADDRESS,
                    eventAuthority,
                    program,
                }),
            ],
        }
    }

    /**
     * The dynamic vaults of both mints, with an initialize instruction for
     * each vault that does not exist yet.
     */
    private async ensureDynamicVaults(
        payer: TransactionSigner,
        mints: [Address, Address]
    ): Promise<{
        vaults: {
            vault: Address
            tokenVault: Address
            lpMint: Address
        }[]
        preInstructions: Instruction[]
    }> {
        const pdas = await Promise.all(
            mints.map((mint) => deriveVaultPdas(mint))
        )
        const accounts = await Promise.all(
            pdas.map(({ vaultPda }) => fetchEncodedAccount(this.rpc, vaultPda))
        )
        const preInstructions: Instruction[] = []
        const vaults = []
        for (const [i, mint] of mints.entries()) {
            const account = accounts[i]
            // A vault address that holds lamports and no data is not initialized yet.
            const vault =
                account.exists && account.data.length > 0
                    ? getVaultDecoder().decode(account.data)
                    : null
            if (!vault) {
                preInstructions.push(
                    createInitializePermissionlessDynamicVaultIx(
                        mint,
                        pdas[i],
                        payer
                    )
                )
            }
            vaults.push({
                vault: pdas[i].vaultPda,
                tokenVault: pdas[i].tokenVaultPda,
                lpMint: vault ? vault.lpMint : pdas[i].lpMintPda,
            })
        }
        return { vaults, preInstructions }
    }

    /**
     * Build a transaction that migrates a completed virtual pool to DAMM v1.
     *
     * @deprecated Fails from DAMM v1 release 0.6.0, which no longer creates pools.
     */
    async migrateToDammV1(
        params: MigrateToDammV1Params
    ): Promise<{ instructions: Instruction[] }> {
        const { pool, payer } = params
        const { virtualPool, poolConfigState } =
            await this.getPoolWithConfig(pool)
        const dammConfig = resolveDammConfig(
            params.dammConfig,
            DAMM_V1_MIGRATION_FEE_ADDRESS,
            poolConfigState
        )
        const { baseMint } = virtualPool.poolState
        const { quoteMint } = poolConfigState

        const dammPool = await deriveDammV1PoolAddress(
            dammConfig,
            baseMint,
            quoteMint
        )
        const lpMint = await deriveDammV1LpMintAddress(dammPool)
        const {
            vaults: [a, b],
            preInstructions,
        } = await this.ensureDynamicVaults(payer, [baseMint, quoteMint])
        const { poolAuthority } = await this.programAccounts()
        const [
            migrationMetadata,
            aVaultLp,
            bVaultLp,
            virtualPoolLp,
            protocolTokenAFee,
            protocolTokenBFee,
            mintMetadata,
        ] = await Promise.all([
            deriveDammV1MigrationMetadataAddress(pool),
            deriveDammV1VaultLPAddress(a.vault, dammPool),
            deriveDammV1VaultLPAddress(b.vault, dammPool),
            findAssociatedTokenAccount(
                lpMint,
                poolAuthority,
                TOKEN_PROGRAM_ADDRESS
            ),
            deriveDammV1ProtocolFeeAddress(baseMint, dammPool),
            deriveDammV1ProtocolFeeAddress(quoteMint, dammPool),
            deriveMintMetadata(lpMint),
        ])

        return {
            instructions: [
                ...preInstructions,
                getMigrateMeteoraDammInstruction({
                    virtualPool: pool,
                    migrationMetadata,
                    config: virtualPool.poolState.config,
                    poolAuthority,
                    pool: dammPool,
                    dammConfig,
                    lpMint,
                    tokenAMint: baseMint,
                    tokenBMint: quoteMint,
                    aVault: a.vault,
                    bVault: b.vault,
                    aTokenVault: a.tokenVault,
                    bTokenVault: b.tokenVault,
                    aVaultLpMint: a.lpMint,
                    bVaultLpMint: b.lpMint,
                    aVaultLp,
                    bVaultLp,
                    baseVault: virtualPool.poolState.baseVault,
                    quoteVault: virtualPool.poolState.quoteVault,
                    virtualPoolLp,
                    protocolTokenAFee,
                    protocolTokenBFee,
                    payer,
                    mintMetadata,
                    metadataProgram: METAPLEX_PROGRAM_ID,
                    ammProgram: DAMM_V1_PROGRAM_ID,
                    vaultProgram: VAULT_PROGRAM_ID,
                    tokenProgram: TOKEN_PROGRAM_ADDRESS,
                    associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ADDRESS,
                    systemProgram: SYSTEM_PROGRAM_ADDRESS,
                }),
            ],
        }
    }

    /**
     * Build a transaction that locks the partner's or the creator's DAMM v1 LP tokens.
     *
     * @deprecated Fails from DAMM v1 release 0.6.0, which no longer locks LP tokens.
     */
    async lockDammV1LpToken(
        params: DammLpTokenParams
    ): Promise<{ instructions: Instruction[] }> {
        const { pool, payer, isPartner } = params
        const { virtualPool, poolConfigState } =
            await this.getPoolWithConfig(pool)
        const dammConfig = resolveDammConfig(
            params.dammConfig,
            DAMM_V1_MIGRATION_FEE_ADDRESS,
            poolConfigState
        )
        const { baseMint } = virtualPool.poolState
        const { quoteMint } = poolConfigState
        const owner = isPartner
            ? poolConfigState.feeClaimer
            : virtualPool.poolState.creator

        const dammPool = await deriveDammV1PoolAddress(
            dammConfig,
            baseMint,
            quoteMint
        )
        const lpMint = await deriveDammV1LpMintAddress(dammPool)
        const {
            vaults: [a, b],
            preInstructions,
        } = await this.ensureDynamicVaults(payer, [baseMint, quoteMint])

        const lockEscrow = await deriveDammV1LockEscrowAddress(dammPool, owner)
        const lockEscrowAccount = await fetchEncodedAccount(
            this.rpc,
            lockEscrow
        )
        // A lock escrow address that holds lamports and no data is not created yet.
        if (!lockEscrowAccount.exists || lockEscrowAccount.data.length === 0) {
            preInstructions.push(
                createLockEscrowIx(payer, dammPool, lpMint, owner, lockEscrow)
            )
        }
        const escrowVault = await findAssociatedTokenAccount(
            lpMint,
            lockEscrow,
            TOKEN_PROGRAM_ADDRESS
        )
        preInstructions.push(
            getCreateAssociatedTokenIdempotentInstruction({
                payer,
                ata: escrowVault,
                owner: lockEscrow,
                mint: lpMint,
                tokenProgram: TOKEN_PROGRAM_ADDRESS,
            })
        )
        const { poolAuthority } = await this.programAccounts()
        const [migrationMetadata, sourceTokens, aVaultLp, bVaultLp] =
            await Promise.all([
                deriveDammV1MigrationMetadataAddress(pool),
                findAssociatedTokenAccount(
                    lpMint,
                    poolAuthority,
                    TOKEN_PROGRAM_ADDRESS
                ),
                deriveDammV1VaultLPAddress(a.vault, dammPool),
                deriveDammV1VaultLPAddress(b.vault, dammPool),
            ])

        return {
            instructions: [
                ...preInstructions,
                getMigrateMeteoraDammLockLpTokenInstruction({
                    virtualPool: pool,
                    migrationMetadata,
                    poolAuthority,
                    pool: dammPool,
                    lpMint,
                    lockEscrow,
                    owner,
                    sourceTokens,
                    escrowVault,
                    aVault: a.vault,
                    bVault: b.vault,
                    aVaultLp,
                    bVaultLp,
                    aVaultLpMint: a.lpMint,
                    bVaultLpMint: b.lpMint,
                    ammProgram: DAMM_V1_PROGRAM_ID,
                    tokenProgram: TOKEN_PROGRAM_ADDRESS,
                }),
            ],
        }
    }

    /** Build a transaction that sends the partner's or the creator's DAMM v1 LP tokens to them. */
    async claimDammV1LpToken(
        params: DammLpTokenParams
    ): Promise<{ instructions: Instruction[] }> {
        const { pool, payer, isPartner } = params
        const { virtualPool, poolConfigState } =
            await this.getPoolWithConfig(pool)
        const dammConfig = resolveDammConfig(
            params.dammConfig,
            DAMM_V1_MIGRATION_FEE_ADDRESS,
            poolConfigState
        )
        const owner = isPartner
            ? poolConfigState.feeClaimer
            : virtualPool.poolState.creator

        const dammPool = await deriveDammV1PoolAddress(
            dammConfig,
            virtualPool.poolState.baseMint,
            poolConfigState.quoteMint
        )
        const lpMint = await deriveDammV1LpMintAddress(dammPool)
        const { poolAuthority } = await this.programAccounts()
        const [destinationToken, sourceToken, migrationMetadata] =
            await Promise.all([
                findAssociatedTokenAccount(
                    lpMint,
                    owner,
                    TOKEN_PROGRAM_ADDRESS
                ),
                findAssociatedTokenAccount(
                    lpMint,
                    poolAuthority,
                    TOKEN_PROGRAM_ADDRESS
                ),
                deriveDammV1MigrationMetadataAddress(pool),
            ])

        return {
            instructions: [
                getCreateAssociatedTokenIdempotentInstruction({
                    payer,
                    ata: destinationToken,
                    owner,
                    mint: lpMint,
                    tokenProgram: TOKEN_PROGRAM_ADDRESS,
                }),
                getMigrateMeteoraDammClaimLpTokenInstruction({
                    virtualPool: pool,
                    migrationMetadata,
                    poolAuthority,
                    lpMint,
                    sourceToken,
                    destinationToken,
                    owner,
                    sender: payer,
                    tokenProgram: TOKEN_PROGRAM_ADDRESS,
                }),
            ],
        }
    }

    /**
     * Build the transaction that migrates a completed virtual pool to DAMM v2,
     * with the keypairs of the two position NFT mints it creates.
     */
    async migrateToDammV2(
        params: MigrateToDammV2Params
    ): Promise<MigrateToDammV2Response> {
        const { pool, payer } = params
        const { virtualPool, poolConfigState } =
            await this.getPoolWithConfig(pool)
        const dammConfig = resolveDammConfig(
            params.dammConfig,
            DAMM_V2_MIGRATION_FEE_ADDRESS,
            poolConfigState
        )
        const { baseMint } = virtualPool.poolState
        const { quoteMint } = poolConfigState

        const dammPool = await deriveDammV2PoolAddress(
            dammConfig,
            baseMint,
            quoteMint
        )
        const [firstPositionNftKeypair, secondPositionNftKeypair] =
            await Promise.all([
                generateKeyPairSigner(),
                generateKeyPairSigner(),
            ])
        const [
            { poolAuthority },
            migrationMetadata,
            firstPosition,
            firstPositionNftAccount,
            secondPosition,
            secondPositionNftAccount,
            dammPoolAuthority,
            tokenAVault,
            tokenBVault,
            dammEventAuthority,
        ] = await Promise.all([
            this.programAccounts(),
            deriveDammV2MigrationMetadataAddress(pool),
            derivePositionAddress(firstPositionNftKeypair.address),
            derivePositionNftAccount(firstPositionNftKeypair.address),
            derivePositionAddress(secondPositionNftKeypair.address),
            derivePositionNftAccount(secondPositionNftKeypair.address),
            deriveDammV2PoolAuthority(),
            deriveDammV2TokenVaultAddress(dammPool, baseMint),
            deriveDammV2TokenVaultAddress(dammPool, quoteMint),
            deriveDammV2EventAuthority(),
        ])

        const instruction = getMigrationDammV2Instruction({
            virtualPool: pool,
            migrationMetadata,
            config: virtualPool.poolState.config,
            poolAuthority,
            pool: dammPool,
            firstPositionNftMint: firstPositionNftKeypair,
            firstPosition,
            firstPositionNftAccount,
            secondPositionNftMint: secondPositionNftKeypair,
            secondPosition,
            secondPositionNftAccount,
            dammPoolAuthority,
            ammProgram: DAMM_V2_PROGRAM_ID,
            baseMint,
            quoteMint,
            tokenAVault,
            tokenBVault,
            baseVault: virtualPool.poolState.baseVault,
            quoteVault: virtualPool.poolState.quoteVault,
            payer,
            tokenBaseProgram: getTokenProgram(poolConfigState.tokenType),
            tokenQuoteProgram: getTokenProgram(poolConfigState.quoteTokenFlag),
            token2022Program: TOKEN_2022_PROGRAM_ADDRESS,
            systemProgram: SYSTEM_PROGRAM_ADDRESS,
            dammEventAuthority,
        })

        return {
            instructions: [
                withRemainingAccounts(instruction, [
                    { address: dammConfig, role: AccountRole.READONLY },
                ]),
            ],
            firstPositionNftKeypair,
            secondPositionNftKeypair,
        }
    }
}
