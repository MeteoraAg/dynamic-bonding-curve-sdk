import {
    containsBytes,
    fetchEncodedAccount,
    getBase58Decoder,
    getBase64Encoder,
    type Address,
    type Base58EncodedBytes,
    type Decoder,
    type GetProgramAccountsMemcmpFilter,
    type ReadonlyUint8Array,
} from '@solana/kit'
import {
    createProgramAccountFilter,
    deriveDammV1MigrationMetadataAddress,
    deriveDbcPoolMetadata,
    derivePartnerMetadata,
    deriveTokenBadgeAddress,
    getBaseTokenForSwap,
    getSurplusBreakdown,
    type DbcRpc,
} from '../helpers'
import {
    CONFIG_WITH_TRANSFER_HOOK_DISCRIMINATOR,
    getConfigWithTransferHookDecoder,
    getMeteoraDammMigrationMetadataDecoder,
    getPartnerMetadataDecoder,
    getPoolConfigDecoder,
    getTokenBadgeDecoder,
    getTransferHookPoolDecoder,
    getVirtualPoolDecoder,
    getVirtualPoolMetadataDecoder,
    POOL_CONFIG_DISCRIMINATOR,
    TRANSFER_HOOK_POOL_DISCRIMINATOR,
    VIRTUAL_POOL_DISCRIMINATOR,
} from '../generated/dynamic-bonding-curve'
import { DYNAMIC_BONDING_CURVE_PROGRAM_ID } from '../constants'
import type {
    ConfigWithTransferHook,
    MeteoraDammMigrationMetadata,
    PartnerMetadata,
    PoolConfig,
    ProgramAccount,
    TokenBadge,
    VirtualPool,
    VirtualPoolMetadata,
} from '../types'
import Decimal from 'decimal.js'
import type { DbcProvider } from '../client'

// memcmp offsets: the 8-byte Anchor discriminator, then the account's fields
// in declaration order (state/config.rs, state/virtual_pool.rs, state/*_metadata.rs)
const DISCRIMINATOR_SIZE = 8
const PUBKEY_SIZE = 32
const VOLATILITY_TRACKER_SIZE = 64
// PoolConfig: quote_mint, fee_claimer, ...
const POOL_CONFIG_FEE_CLAIMER_OFFSET = DISCRIMINATOR_SIZE + PUBKEY_SIZE
// VirtualPool: volatility_tracker, config, creator, base_mint, ...
const VIRTUAL_POOL_CONFIG_OFFSET = DISCRIMINATOR_SIZE + VOLATILITY_TRACKER_SIZE
const VIRTUAL_POOL_CREATOR_OFFSET = VIRTUAL_POOL_CONFIG_OFFSET + PUBKEY_SIZE
const VIRTUAL_POOL_BASE_MINT_OFFSET = VIRTUAL_POOL_CREATOR_OFFSET + PUBKEY_SIZE

export type PoolFeeSummary = {
    poolAddress: Address
    partnerBaseFee: bigint
    partnerQuoteFee: bigint
    creatorBaseFee: bigint
    creatorQuoteFee: bigint
    totalTradingBaseFee: bigint
    totalTradingQuoteFee: bigint
}

function toPoolFeeSummary(pool: ProgramAccount<VirtualPool>): PoolFeeSummary {
    const { poolState } = pool.account
    return {
        poolAddress: pool.publicKey,
        partnerBaseFee: poolState.partnerBaseFee,
        partnerQuoteFee: poolState.partnerQuoteFee,
        creatorBaseFee: poolState.creatorBaseFee,
        creatorQuoteFee: poolState.creatorQuoteFee,
        totalTradingBaseFee: poolState.metrics.totalTradingBaseFee,
        totalTradingQuoteFee: poolState.metrics.totalTradingQuoteFee,
    }
}

function clampProgress(progress: number): number {
    return Math.min(Math.max(progress, 0), 1)
}

/** Read-only access to DBC accounts. Pools and configs come in a standard and a transfer-hook variant. */
export class StateService {
    private rpc: DbcRpc

    constructor(provider: DbcProvider) {
        this.rpc = provider.rpc
    }

    private async fetchProgramAccounts<T>(
        discriminator: ReadonlyUint8Array,
        decoder: Decoder<T>,
        filters: GetProgramAccountsMemcmpFilter[] = []
    ): Promise<ProgramAccount<T>[]> {
        const accounts = await this.rpc
            .getProgramAccounts(DYNAMIC_BONDING_CURVE_PROGRAM_ID, {
                encoding: 'base64',
                filters: [
                    {
                        memcmp: {
                            offset: 0n,
                            bytes: getBase58Decoder().decode(
                                discriminator
                            ) as Base58EncodedBytes,
                            encoding: 'base58',
                        },
                    },
                    ...filters,
                ],
            })
            .send()
        return accounts.map(({ pubkey, account }) => ({
            publicKey: pubkey,
            account: decoder.decode(getBase64Encoder().encode(account.data[0])),
        }))
    }

    // An address that holds lamports and no data has no account yet.
    private async fetchAccount<T>(
        address: Address,
        decoder: Decoder<T>
    ): Promise<T | null> {
        const account = await fetchEncodedAccount(this.rpc, address)
        return account.exists && account.data.length > 0
            ? decoder.decode(account.data)
            : null
    }

    private async fetchVirtualPools(
        filters?: GetProgramAccountsMemcmpFilter[]
    ): Promise<ProgramAccount<VirtualPool>[]> {
        const [pools, transferHookPools] = await Promise.all([
            this.fetchProgramAccounts(
                VIRTUAL_POOL_DISCRIMINATOR,
                getVirtualPoolDecoder(),
                filters
            ),
            this.fetchProgramAccounts(
                TRANSFER_HOOK_POOL_DISCRIMINATOR,
                getTransferHookPoolDecoder(),
                filters
            ),
        ])
        return [...pools, ...transferHookPools]
    }

    private async fetchPoolConfigs(
        filters?: GetProgramAccountsMemcmpFilter[]
    ): Promise<ProgramAccount<PoolConfig>[]> {
        const [configs, transferHookConfigs] = await Promise.all([
            this.fetchProgramAccounts(
                POOL_CONFIG_DISCRIMINATOR,
                getPoolConfigDecoder(),
                filters
            ),
            this.fetchProgramAccounts(
                CONFIG_WITH_TRANSFER_HOOK_DISCRIMINATOR,
                getConfigWithTransferHookDecoder(),
                filters
            ),
        ])
        return [
            ...configs,
            ...transferHookConfigs.map((account) => ({
                publicKey: account.publicKey,
                account: account.account.config,
            })),
        ]
    }

    /** Fetch a config and say which account variant holds it. */
    async getPoolConfigWithKind(configAddress: Address): Promise<{
        poolConfig: PoolConfig
        transferHookConfig: ConfigWithTransferHook | null
    } | null> {
        const account = await fetchEncodedAccount(this.rpc, configAddress)
        if (!account.exists) {
            return null
        }
        if (containsBytes(account.data, POOL_CONFIG_DISCRIMINATOR, 0)) {
            return {
                poolConfig: getPoolConfigDecoder().decode(account.data),
                transferHookConfig: null,
            }
        }
        if (
            containsBytes(
                account.data,
                CONFIG_WITH_TRANSFER_HOOK_DISCRIMINATOR,
                0
            )
        ) {
            const transferHookConfig =
                getConfigWithTransferHookDecoder().decode(account.data)
            return { poolConfig: transferHookConfig.config, transferHookConfig }
        }
        return null
    }

    async getPoolConfig(configAddress: Address): Promise<PoolConfig | null> {
        const found = await this.getPoolConfigWithKind(configAddress)
        return found?.poolConfig ?? null
    }

    async isTransferHookConfig(configAddress: Address): Promise<boolean> {
        const found = await this.getPoolConfigWithKind(configAddress)
        return Boolean(found?.transferHookConfig)
    }

    async getConfigWithTransferHook(
        configAddress: Address
    ): Promise<ConfigWithTransferHook | null> {
        const found = await this.getPoolConfigWithKind(configAddress)
        return found?.transferHookConfig ?? null
    }

    async getPoolConfigs(): Promise<ProgramAccount<PoolConfig>[]> {
        return this.fetchPoolConfigs()
    }

    /** Fetch all pool configs whose fee claimer is `owner`. */
    async getPoolConfigsByOwner(
        owner: Address
    ): Promise<ProgramAccount<PoolConfig>[]> {
        return this.fetchPoolConfigs(
            createProgramAccountFilter(owner, POOL_CONFIG_FEE_CLAIMER_OFFSET)
        )
    }

    /** Fetch a pool and say whether it is the transfer-hook variant. */
    async getPoolWithKind(poolAddress: Address): Promise<{
        virtualPool: VirtualPool
        isTransferHookPool: boolean
    } | null> {
        const account = await fetchEncodedAccount(this.rpc, poolAddress)
        if (!account.exists) {
            return null
        }
        if (containsBytes(account.data, VIRTUAL_POOL_DISCRIMINATOR, 0)) {
            return {
                virtualPool: getVirtualPoolDecoder().decode(account.data),
                isTransferHookPool: false,
            }
        }
        if (containsBytes(account.data, TRANSFER_HOOK_POOL_DISCRIMINATOR, 0)) {
            return {
                virtualPool: getTransferHookPoolDecoder().decode(account.data),
                isTransferHookPool: true,
            }
        }
        return null
    }

    async getPool(poolAddress: Address): Promise<VirtualPool | null> {
        const found = await this.getPoolWithKind(poolAddress)
        return found?.virtualPool ?? null
    }

    async isTransferHookPool(poolAddress: Address): Promise<boolean> {
        const found = await this.getPoolWithKind(poolAddress)
        return found?.isTransferHookPool ?? false
    }

    private async getPoolAndConfig(
        poolAddress: Address
    ): Promise<{ pool: VirtualPool; config: PoolConfig }> {
        const pool = await this.getPool(poolAddress)
        if (!pool) {
            throw new Error(`Pool not found: ${poolAddress}`)
        }
        const config = await this.getPoolConfig(pool.poolState.config)
        if (!config) {
            throw new Error(`Pool config not found: ${pool.poolState.config}`)
        }
        return { pool, config }
    }

    async getPools(): Promise<ProgramAccount<VirtualPool>[]> {
        return this.fetchVirtualPools()
    }

    async getPoolsByConfig(
        configAddress: Address
    ): Promise<ProgramAccount<VirtualPool>[]> {
        return this.fetchVirtualPools(
            createProgramAccountFilter(
                configAddress,
                VIRTUAL_POOL_CONFIG_OFFSET
            )
        )
    }

    async getPoolsByCreator(
        creatorAddress: Address
    ): Promise<ProgramAccount<VirtualPool>[]> {
        return this.fetchVirtualPools(
            createProgramAccountFilter(
                creatorAddress,
                VIRTUAL_POOL_CREATOR_OFFSET
            )
        )
    }

    /** Fetch the first virtual pool that uses a base mint. */
    async getPoolByBaseMint(
        baseMint: Address
    ): Promise<ProgramAccount<VirtualPool> | null> {
        const pools = await this.fetchVirtualPools(
            createProgramAccountFilter(baseMint, VIRTUAL_POOL_BASE_MINT_OFFSET)
        )
        return pools[0] ?? null
    }

    async getPoolMigrationQuoteThreshold(
        poolAddress: Address
    ): Promise<bigint> {
        const { config } = await this.getPoolAndConfig(poolAddress)
        return config.migrationQuoteThreshold
    }

    /** Quote reserve over the migration threshold, from 0 to 1. */
    async getPoolQuoteTokenCurveProgress(
        poolAddress: Address
    ): Promise<number> {
        const { pool, config } = await this.getPoolAndConfig(poolAddress)
        return clampProgress(
            new Decimal(pool.poolState.quoteReserve.toString())
                .div(new Decimal(config.migrationQuoteThreshold.toString()))
                .toNumber()
        )
    }

    /** Base sold over the base the curve sells before migration, from 0 to 1. */
    async getPoolBaseTokenCurveProgress(poolAddress: Address): Promise<number> {
        const { pool, config } = await this.getPoolAndConfig(poolAddress)
        const baseSold = getBaseTokenForSwap(
            config.sqrtStartPrice,
            pool.poolState.sqrtPrice,
            config.curve
        )
        const totalBaseForSale = getBaseTokenForSwap(
            config.sqrtStartPrice,
            config.migrationSqrtPrice,
            config.curve
        )
        return clampProgress(
            new Decimal(baseSold.toString())
                .div(new Decimal(totalBaseForSale.toString()))
                .toNumber()
        )
    }

    /** The metadata created with createPoolMetadata, or null when there is none. */
    async getPoolMetadata(
        poolAddress: Address
    ): Promise<VirtualPoolMetadata | null> {
        return this.fetchAccount(
            await deriveDbcPoolMetadata(poolAddress),
            getVirtualPoolMetadataDecoder()
        )
    }

    /** The metadata created with createPartnerMetadata for a fee claimer, or null when there is none. */
    async getPartnerMetadata(
        partnerAddress: Address
    ): Promise<PartnerMetadata | null> {
        return this.fetchAccount(
            await derivePartnerMetadata(partnerAddress),
            getPartnerMetadataDecoder()
        )
    }

    /**
     * The surplus split the program pays on partnerWithdrawSurplus and
     * creatorWithdrawSurplus, and whether each side has already withdrawn.
     */
    async getPoolSurplus(poolAddress: Address): Promise<{
        total: bigint
        partner: bigint
        creator: bigint
        protocol: bigint
        partnerWithdrawn: boolean
        creatorWithdrawn: boolean
    }> {
        const { pool, config } = await this.getPoolAndConfig(poolAddress)
        return {
            ...getSurplusBreakdown(
                pool.poolState.quoteReserve,
                config.migrationQuoteThreshold,
                config.creatorTradingFeePercentage
            ),
            partnerWithdrawn: pool.poolState.isPartnerWithdrawSurplus === 1,
            creatorWithdrawn: pool.poolState.isCreatorWithdrawSurplus === 1,
        }
    }

    /** Unclaimed partner and creator fees, and lifetime trading fees, of a pool. */
    async getPoolFeeMetrics(poolAddress: Address): Promise<{
        current: {
            partnerBaseFee: bigint
            partnerQuoteFee: bigint
            creatorBaseFee: bigint
            creatorQuoteFee: bigint
        }
        total: {
            totalTradingBaseFee: bigint
            totalTradingQuoteFee: bigint
        }
    }> {
        const pool = await this.getPool(poolAddress)
        if (!pool) {
            throw new Error(`Pool not found: ${poolAddress}`)
        }
        const { poolState } = pool
        return {
            current: {
                partnerBaseFee: poolState.partnerBaseFee,
                partnerQuoteFee: poolState.partnerQuoteFee,
                creatorBaseFee: poolState.creatorBaseFee,
                creatorQuoteFee: poolState.creatorQuoteFee,
            },
            total: {
                totalTradingBaseFee: poolState.metrics.totalTradingBaseFee,
                totalTradingQuoteFee: poolState.metrics.totalTradingQuoteFee,
            },
        }
    }

    /**
     * Claimed, unclaimed and total trading fees split between creator and
     * partner. The program floors the creator share per swap, so the split of
     * the lifetime total is an estimate.
     */
    async getPoolFeeBreakdown(poolAddress: Address): Promise<{
        creator: {
            unclaimedBaseFee: bigint
            unclaimedQuoteFee: bigint
            claimedBaseFee: bigint
            claimedQuoteFee: bigint
            totalBaseFee: bigint
            totalQuoteFee: bigint
        }
        partner: {
            unclaimedBaseFee: bigint
            unclaimedQuoteFee: bigint
            claimedBaseFee: bigint
            claimedQuoteFee: bigint
            totalBaseFee: bigint
            totalQuoteFee: bigint
        }
    }> {
        const { pool, config } = await this.getPoolAndConfig(poolAddress)
        const { poolState } = pool
        const creatorShare = BigInt(config.creatorTradingFeePercentage)

        const split = (
            total: bigint,
            creatorUnclaimed: bigint,
            partnerUnclaimed: bigint
        ) => {
            const creatorTotal = (total * creatorShare) / 100n
            const partnerTotal = total - creatorTotal
            const creatorClaimed =
                creatorTotal > creatorUnclaimed
                    ? creatorTotal - creatorUnclaimed
                    : 0n
            const partnerClaimed =
                partnerTotal > partnerUnclaimed
                    ? partnerTotal - partnerUnclaimed
                    : 0n
            return { creatorClaimed, partnerClaimed }
        }
        const base = split(
            poolState.metrics.totalTradingBaseFee,
            poolState.creatorBaseFee,
            poolState.partnerBaseFee
        )
        const quote = split(
            poolState.metrics.totalTradingQuoteFee,
            poolState.creatorQuoteFee,
            poolState.partnerQuoteFee
        )

        return {
            creator: {
                unclaimedBaseFee: poolState.creatorBaseFee,
                unclaimedQuoteFee: poolState.creatorQuoteFee,
                claimedBaseFee: base.creatorClaimed,
                claimedQuoteFee: quote.creatorClaimed,
                totalBaseFee: poolState.creatorBaseFee + base.creatorClaimed,
                totalQuoteFee: poolState.creatorQuoteFee + quote.creatorClaimed,
            },
            partner: {
                unclaimedBaseFee: poolState.partnerBaseFee,
                unclaimedQuoteFee: poolState.partnerQuoteFee,
                claimedBaseFee: base.partnerClaimed,
                claimedQuoteFee: quote.partnerClaimed,
                totalBaseFee: poolState.partnerBaseFee + base.partnerClaimed,
                totalQuoteFee: poolState.partnerQuoteFee + quote.partnerClaimed,
            },
        }
    }

    async getPoolsFeesByConfig(
        configAddress: Address
    ): Promise<PoolFeeSummary[]> {
        const pools = await this.getPoolsByConfig(configAddress)
        return pools.map(toPoolFeeSummary)
    }

    async getPoolsFeesByCreator(
        creatorAddress: Address
    ): Promise<PoolFeeSummary[]> {
        const pools = await this.getPoolsByCreator(creatorAddress)
        return pools.map(toPoolFeeSummary)
    }

    async getDammV1MigrationMetadata(
        poolAddress: Address
    ): Promise<MeteoraDammMigrationMetadata | null> {
        return this.fetchAccount(
            await deriveDammV1MigrationMetadataAddress(poolAddress),
            getMeteoraDammMigrationMetadataDecoder()
        )
    }

    async getTokenBadge(tokenMint: Address): Promise<TokenBadge | null> {
        return this.fetchAccount(
            await deriveTokenBadgeAddress(tokenMint),
            getTokenBadgeDecoder()
        )
    }
}
