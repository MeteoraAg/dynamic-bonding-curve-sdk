import {
    AccountRole,
    type Address,
    type Instruction,
    type TransactionSigner,
} from '@solana/kit'
import { SYSTEM_PROGRAM_ADDRESS } from '@solana-program/system'
import {
    getClaimCreatorTradingFee2Instruction,
    getClaimCreatorTradingFeeInstruction,
    getCreateVirtualPoolMetadataInstruction,
    getCreatorWithdrawSurplusInstruction,
    getTransferPoolCreatorInstruction,
} from '../generated/dynamic-bonding-curve'
import {
    type ClaimCreatorTradingFeeParams,
    type ClaimCreatorTradingFeeToReceiverParams,
    type CreatePoolParams,
    type CreatePoolWithFirstBuyParams,
    type CreatePoolWithFirstBuyWithTransferHookParams,
    type CreatePoolWithPartnerAndCreatorFirstBuyParams,
    type CreatePoolWithPartnerAndCreatorFirstBuyWithTransferHookParams,
    type CreatePoolWithTransferHookParams,
    type CreateVirtualPoolMetadataParams,
    type CreatorWithdrawSurplusParams,
    type FirstBuyParams,
    type FirstBuyWithTransferHookParams,
    type PoolConfig,
    type TransferPoolCreatorParams,
    type WithdrawMigrationFeeParams,
} from '../types'
import { DynamicBondingCurveProgram } from './program'
import {
    deriveDammV1MigrationMetadataAddress,
    deriveDbcPoolMetadata,
    assertConfigAllowsNewPool,
    hasMintAuthority,
    validateMinimumLockedLiquidity,
    withRemainingAccounts,
} from '../helpers'
import { getFeeSchedulerMinBaseFeeNumerator } from '../math/poolFees/feeScheduler'
import {
    LEGACY_CONFIG_VERSION,
    MIN_FEE_NUMERATOR,
    MIN_LOCKED_LIQUIDITY_BPS,
} from '../constants'

function toFirstBuyParams<T extends { receiver: Address }>(
    buyer: TransactionSigner,
    params: T
): T & { buyer: TransactionSigner } {
    return { buyer, ...params }
}

export class CreatorService extends DynamicBondingCurveProgram {
    private async fetchConfigForNewPool(config: Address) {
        const found = await this.state.getPoolConfigWithKind(config)
        if (!found) {
            throw new Error(`Pool config not found: ${config}`)
        }
        return found
    }

    /**
     * The checks initialize_pool makes on a config after its variant: no
     * deprecated options, mint authority only on transfer-hook configs, 10%
     * locked at day 1, and a scheduler that stays above the minimum fee.
     */
    private assertNewPoolAllowed(
        poolConfig: PoolConfig,
        isTransferHook: boolean
    ): void {
        assertConfigAllowsNewPool({
            baseFeeMode: poolConfig.poolFees.baseFee.baseFeeMode,
            migrationOption: poolConfig.migrationOption,
        })
        if (
            !isTransferHook &&
            hasMintAuthority(poolConfig.tokenUpdateAuthority)
        ) {
            throw new Error(
                'Mint authority token update options are only supported for transfer-hook configs'
            )
        }
        if (
            !validateMinimumLockedLiquidity(
                poolConfig.partnerPermanentLockedLiquidityPercentage,
                poolConfig.creatorPermanentLockedLiquidityPercentage,
                poolConfig.partnerLiquidityVestingInfo,
                poolConfig.creatorLiquidityVestingInfo
            )
        ) {
            throw new Error(
                `Config must lock at least ${MIN_LOCKED_LIQUIDITY_BPS} BPS of migrated liquidity at day 1`
            )
        }

        const { baseFee } = poolConfig.poolFees
        const minBaseFeeNumerator = getFeeSchedulerMinBaseFeeNumerator(
            baseFee.cliffFeeNumerator,
            baseFee.firstFactor,
            baseFee.thirdFactor,
            baseFee.baseFeeMode
        )
        if (minBaseFeeNumerator < BigInt(MIN_FEE_NUMERATOR)) {
            throw new Error(
                `Config minimum base fee numerator ${minBaseFeeNumerator.toString()} is below ${MIN_FEE_NUMERATOR}`
            )
        }
    }

    /** The config a standard pool is created from. */
    private async getPoolConfigForNewPool(
        config: Address
    ): Promise<PoolConfig> {
        const { poolConfig, transferHookConfig } =
            await this.fetchConfigForNewPool(config)
        if (transferHookConfig) {
            throw new Error(
                'Config uses a transfer hook, create the pool with the transfer-hook method'
            )
        }
        this.assertNewPoolAllowed(poolConfig, false)
        return poolConfig
    }

    /**
     * The config a transfer-hook pool is created from and its hook program.
     * `transferHookProgram` must match the config's when given.
     */
    private async getTransferHookPoolConfigForNewPool(
        config: Address,
        transferHookProgram?: Address
    ): Promise<{ poolConfig: PoolConfig; transferHookProgram: Address }> {
        const { poolConfig, transferHookConfig } =
            await this.fetchConfigForNewPool(config)
        if (!transferHookConfig) {
            throw new Error(
                'Config does not use a transfer hook, create the pool with the standard method'
            )
        }
        if (
            transferHookProgram &&
            transferHookConfig.transferHookProgram !== transferHookProgram
        ) {
            throw new Error(
                `Transfer hook program does not match config: expected ${transferHookConfig.transferHookProgram}`
            )
        }
        this.assertNewPoolAllowed(poolConfig, true)
        return {
            poolConfig,
            transferHookProgram: transferHookConfig.transferHookProgram,
        }
    }

    private async createPoolWithFirstBuys(
        createPoolParam: CreatePoolParams,
        firstBuys: (FirstBuyParams | undefined)[]
    ): Promise<{ instructions: Instruction[] }> {
        const poolConfig = await this.getPoolConfigForNewPool(
            createPoolParam.config
        )
        const quote = await this.resolveQuoteMint(
            poolConfig.quoteMint,
            createPoolParam.tokenBadge,
            // a legacy config was never checked against the transfer fee rules
            poolConfig.version !== LEGACY_CONFIG_VERSION
        )
        const instructions = await this.buildCreatePool(
            createPoolParam,
            poolConfig.tokenType,
            quote
        )
        for (const firstBuy of firstBuys) {
            if (firstBuy && firstBuy.buyAmount > 0n) {
                instructions.push(
                    ...(await this.buildSwapBuy(
                        firstBuy,
                        createPoolParam.baseMint.address,
                        createPoolParam.config,
                        poolConfig.tokenType,
                        quote,
                        poolConfig.enableFirstSwapWithMinFee === 1
                    ))
                )
            }
        }
        return { instructions }
    }

    private async createPoolWithTransferHookFirstBuys(
        createPoolParam: CreatePoolWithTransferHookParams,
        firstBuys: (FirstBuyWithTransferHookParams | undefined)[]
    ): Promise<{ instructions: Instruction[] }> {
        const { poolConfig, transferHookProgram } =
            await this.getTransferHookPoolConfigForNewPool(
                createPoolParam.config,
                createPoolParam.transferHookProgram
            )
        const quote = await this.resolveQuoteMint(
            poolConfig.quoteMint,
            createPoolParam.tokenBadge,
            false
        )
        const instructions = await this.buildCreatePoolWithTransferHook(
            createPoolParam,
            transferHookProgram,
            quote
        )
        for (const firstBuy of firstBuys) {
            if (firstBuy && firstBuy.buyAmount > 0n) {
                instructions.push(
                    ...(await this.buildSwap2WithTransferHookBuy(
                        firstBuy,
                        createPoolParam.baseMint.address,
                        createPoolParam.config,
                        quote,
                        poolConfig.enableFirstSwapWithMinFee === 1
                    ))
                )
            }
        }
        return { instructions }
    }

    async createPoolMetadata(
        params: CreateVirtualPoolMetadataParams
    ): Promise<{ instructions: Instruction[] }> {
        const { virtualPool, name, website, logo, creator, payer } = params
        const { eventAuthority, program } = await this.programAccounts()

        return {
            instructions: [
                getCreateVirtualPoolMetadataInstruction({
                    virtualPool,
                    virtualPoolMetadata:
                        await deriveDbcPoolMetadata(virtualPool),
                    creator,
                    payer,
                    systemProgram: SYSTEM_PROGRAM_ADDRESS,
                    eventAuthority,
                    program,
                    metadata: {
                        padding: new Uint8Array(96),
                        name,
                        website,
                        logo,
                    },
                }),
            ],
        }
    }

    /** Build a transaction that initializes a pool from an existing config. */
    async createPool(
        params: CreatePoolParams
    ): Promise<{ instructions: Instruction[] }> {
        return this.createPoolWithFirstBuys(params, [])
    }

    /**
     * Build a transaction that initializes a Token-2022 transfer-hook pool from an existing config.
     * `transferHookProgram` defaults to the config's.
     */
    async createPoolWithTransferHook(
        params: CreatePoolWithTransferHookParams
    ): Promise<{ instructions: Instruction[] }> {
        return this.createPoolWithTransferHookFirstBuys(params, [])
    }

    /** Build one transaction that initializes a pool and appends the first buy when buyAmount is above zero. */
    async createPoolWithFirstBuy(
        params: CreatePoolWithFirstBuyParams
    ): Promise<{ instructions: Instruction[] }> {
        const { createPoolParam, firstBuyParam } = params
        return this.createPoolWithFirstBuys(createPoolParam, [firstBuyParam])
    }

    /** createPoolWithFirstBuy for a transfer-hook config. */
    async createPoolWithFirstBuyWithTransferHook(
        params: CreatePoolWithFirstBuyWithTransferHookParams
    ): Promise<{ instructions: Instruction[] }> {
        const { createPoolParam, firstBuyParam } = params
        return this.createPoolWithTransferHookFirstBuys(createPoolParam, [
            firstBuyParam,
        ])
    }

    /** Build one transaction that initializes a pool and appends the partner's and the creator's first buys. */
    async createPoolWithPartnerAndCreatorFirstBuy(
        params: CreatePoolWithPartnerAndCreatorFirstBuyParams
    ): Promise<{ instructions: Instruction[] }> {
        const { createPoolParam, partnerFirstBuyParam, creatorFirstBuyParam } =
            params
        return this.createPoolWithFirstBuys(createPoolParam, [
            partnerFirstBuyParam &&
                toFirstBuyParams(
                    partnerFirstBuyParam.partner,
                    partnerFirstBuyParam
                ),
            creatorFirstBuyParam &&
                toFirstBuyParams(
                    creatorFirstBuyParam.creator,
                    creatorFirstBuyParam
                ),
        ])
    }

    /** createPoolWithPartnerAndCreatorFirstBuy for a transfer-hook config. */
    async createPoolWithPartnerAndCreatorFirstBuyWithTransferHook(
        params: CreatePoolWithPartnerAndCreatorFirstBuyWithTransferHookParams
    ): Promise<{ instructions: Instruction[] }> {
        const { createPoolParam, partnerFirstBuyParam, creatorFirstBuyParam } =
            params
        return this.createPoolWithTransferHookFirstBuys(createPoolParam, [
            partnerFirstBuyParam &&
                toFirstBuyParams(
                    partnerFirstBuyParam.partner,
                    partnerFirstBuyParam
                ),
            creatorFirstBuyParam &&
                toFirstBuyParams(
                    creatorFirstBuyParam.creator,
                    creatorFirstBuyParam
                ),
        ])
    }

    private async buildClaimTradingFee(
        params: ClaimCreatorTradingFeeToReceiverParams,
        transferHook: boolean
    ): Promise<{ instructions: Instruction[] }> {
        const { creator, maxBaseAmount, maxQuoteAmount } = params
        const { accounts, hook, preInstructions, postInstructions } =
            await this.prepareTradingFeeClaim({
                payer: params.payer,
                feeReceiver: params.receiver,
                claimer: creator,
                pool: params.pool,
                transferHook,
                transferHookMethod: 'claimCreatorTradingFee2',
            })

        if (!hook) {
            return {
                instructions: [
                    ...preInstructions,
                    getClaimCreatorTradingFeeInstruction({
                        ...accounts,
                        creator,
                        maxBaseAmount,
                        maxQuoteAmount,
                    }),
                    ...postInstructions,
                ],
            }
        }
        return {
            instructions: [
                ...preInstructions,
                withRemainingAccounts(
                    getClaimCreatorTradingFee2Instruction({
                        ...accounts,
                        creator,
                        maxBaseAmount,
                        maxQuoteAmount,
                        transferHookAccountsInfo: hook.info,
                    }),
                    hook.accounts
                ),
                ...postInstructions,
            ],
        }
    }

    /**
     * Build a transaction that claims creator trading fees to receiver, or to
     * creator when no receiver is given. A native SOL fee is unwrapped to
     * receiver through a temporary account derived from creator.
     */
    async claimCreatorTradingFee(
        params: ClaimCreatorTradingFeeParams
    ): Promise<{ instructions: Instruction[] }> {
        return this.buildClaimTradingFee(
            { ...params, receiver: params.receiver ?? params.creator.address },
            false
        )
    }

    /** claimCreatorTradingFee with a required receiver. */
    async claimCreatorTradingFeeToReceiver(
        params: ClaimCreatorTradingFeeToReceiverParams
    ): Promise<{ instructions: Instruction[] }> {
        return this.buildClaimTradingFee(params, false)
    }

    /** claimCreatorTradingFeeToReceiver for a pool whose base mint has a transfer hook. */
    async claimCreatorTradingFee2(
        params: ClaimCreatorTradingFeeToReceiverParams
    ): Promise<{ instructions: Instruction[] }> {
        return this.buildClaimTradingFee(params, true)
    }

    async creatorWithdrawSurplus(
        params: CreatorWithdrawSurplusParams
    ): Promise<{ instructions: Instruction[] }> {
        const { creator, pool } = params
        const { accounts, preInstructions, postInstructions } =
            await this.resolveWithdrawAccounts(pool, creator)

        return {
            instructions: [
                ...preInstructions,
                getCreatorWithdrawSurplusInstruction({ ...accounts, creator }),
                ...postInstructions,
            ],
        }
    }

    /**
     * Build a transaction that transfers pool creator ownership.
     * Token-2022 and metadata authorities on the creator wallet are not moved.
     */
    async transferPoolCreator(
        params: TransferPoolCreatorParams
    ): Promise<{ instructions: Instruction[] }> {
        const { pool, creator, newCreator } = params
        if (newCreator === creator.address) {
            throw new Error('newCreator must differ from creator')
        }

        const virtualPool = await this.state.getPool(pool)
        if (!virtualPool) {
            throw new Error(`Pool not found: ${pool}`)
        }

        // read only for a pool already migrated to DAMM v1
        const migrationMetadata =
            await deriveDammV1MigrationMetadataAddress(pool)
        const { eventAuthority, program } = await this.programAccounts()
        return {
            instructions: [
                withRemainingAccounts(
                    getTransferPoolCreatorInstruction({
                        virtualPool: pool,
                        newCreator,
                        config: virtualPool.poolState.config,
                        creator,
                        eventAuthority,
                        program,
                    }),
                    [{ address: migrationMetadata, role: AccountRole.READONLY }]
                ),
            ],
        }
    }

    async creatorWithdrawMigrationFee(
        params: WithdrawMigrationFeeParams
    ): Promise<{ instructions: Instruction[] }> {
        return {
            instructions: await this.buildWithdrawMigrationFee(
                'creator',
                params.pool,
                params.sender
            ),
        }
    }
}
