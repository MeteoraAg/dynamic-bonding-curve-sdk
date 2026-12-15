import type { Instruction } from '@solana/kit'
import { SYSTEM_PROGRAM_ADDRESS } from '@solana-program/system'
import { DynamicBondingCurveProgram } from './program'
import {
    getClaimPartnerPoolCreationFeeInstruction,
    getClaimTradingFee2Instruction,
    getClaimTradingFeeInstruction,
    getCreatePartnerMetadataInstruction,
    getPartnerWithdrawSurplusInstruction,
} from '../generated/dynamic-bonding-curve'
import {
    type ClaimPartnerPoolCreationFeeParams,
    type ClaimPartnerTradingFeeParams,
    type ClaimPartnerTradingFeeToReceiverParams,
    type CreateConfig2Params,
    type CreateConfigAndPoolParams,
    type CreateConfigAndPoolWithFirstBuyParams,
    type CreateConfigAndPoolWithFirstBuyWithTransferHookParams,
    type CreateConfigAndPoolWithTransferHookParams,
    type CreateConfigParams,
    type CreateConfigWithTransferHookParams,
    type CreatePartnerMetadataParams,
    type PartnerWithdrawSurplusParams,
    type WithdrawMigrationFeeParams,
} from '../types'
import { derivePartnerMetadata, withRemainingAccounts } from '../helpers'

export class PartnerService extends DynamicBondingCurveProgram {
    /**
     * Build a transaction that creates a partner-owned pool config.
     * @deprecated Use `createConfig2`. This instruction rejects a quote mint with a non-zero transfer fee or a live transfer fee config authority.
     */
    async createConfig(
        params: CreateConfigParams
    ): Promise<{ instructions: Instruction[] }> {
        const {
            config,
            feeClaimer,
            leftoverReceiver,
            quoteMint,
            payer,
            tokenBadge,
            ...configParam
        } = params

        const { instructions } = await this.buildCreateConfig({
            configParam,
            config,
            feeClaimer,
            leftoverReceiver,
            payer,
            quoteMint,
            tokenBadge,
        })
        return { instructions }
    }

    /**
     * Build a transaction that creates a partner-owned pool config.
     * `transferFeeParameters` sets the base mint fee, including at 0 basis points. Pass `null` when there is no base fee.
     */
    async createConfig2(
        params: CreateConfig2Params
    ): Promise<{ instructions: Instruction[] }> {
        const {
            config,
            feeClaimer,
            leftoverReceiver,
            quoteMint,
            payer,
            tokenBadge,
            transferFeeParameters = null,
            ...configParam
        } = params

        const { instructions } = await this.buildCreateConfig2({
            configParam,
            config,
            feeClaimer,
            leftoverReceiver,
            payer,
            quoteMint,
            tokenBadge,
            transferFeeParameters,
        })
        return { instructions }
    }

    /** Build a transaction that creates a partner-owned transfer-hook pool config. */
    async createConfigWithTransferHook(
        params: CreateConfigWithTransferHookParams
    ): Promise<{ instructions: Instruction[] }> {
        const {
            config,
            feeClaimer,
            leftoverReceiver,
            quoteMint,
            transferHookProgram,
            payer,
            tokenBadge,
            ...configParam
        } = params

        const { instructions } = await this.buildCreateConfigWithTransferHook({
            configParam,
            config,
            feeClaimer,
            leftoverReceiver,
            payer,
            quoteMint,
            tokenBadge,
            transferHookProgram,
        })
        return { instructions }
    }

    /**
     * Build one transaction that creates a config with createConfig2 and initializes its pool.
     * The transaction exceeds the 1232-byte limit once the curve has 8 or more points; use `createConfigAndPoolWithFirstBuy`, which returns the instructions of the two transactions separately.
     */
    async createConfigAndPool(
        params: CreateConfigAndPoolParams
    ): Promise<{ instructions: Instruction[] }> {
        const {
            config,
            feeClaimer,
            leftoverReceiver,
            quoteMint,
            payer,
            preCreatePoolParam,
            tokenBadge,
            transferFeeParameters = null,
            ...configParam
        } = params

        const { instructions: createConfigInstructions, quote } =
            await this.buildCreateConfig2({
                configParam,
                config,
                feeClaimer,
                leftoverReceiver,
                payer,
                quoteMint,
                tokenBadge,
                transferFeeParameters,
            })
        const createPoolInstructions = await this.buildCreatePool(
            { ...preCreatePoolParam, config: config.address, payer },
            params.tokenType,
            quote
        )

        return {
            instructions: [
                ...createConfigInstructions,
                ...createPoolInstructions,
            ],
        }
    }

    /**
     * Build one transaction that creates a transfer-hook config and initializes its pool.
     * The transaction exceeds the 1232-byte limit once the curve has 8 or more points; use `createConfigAndPoolWithFirstBuyWithTransferHook`, which returns the instructions of the two transactions separately.
     */
    async createConfigAndPoolWithTransferHook(
        params: CreateConfigAndPoolWithTransferHookParams
    ): Promise<{ instructions: Instruction[] }> {
        const {
            config,
            feeClaimer,
            leftoverReceiver,
            quoteMint,
            transferHookProgram,
            payer,
            preCreatePoolParam,
            tokenBadge,
            ...configParam
        } = params

        const { instructions: createConfigInstructions, quote } =
            await this.buildCreateConfigWithTransferHook({
                configParam,
                config,
                feeClaimer,
                leftoverReceiver,
                payer,
                quoteMint,
                tokenBadge,
                transferHookProgram,
            })
        const createPoolInstructions =
            await this.buildCreatePoolWithTransferHook(
                { ...preCreatePoolParam, config: config.address, payer },
                transferHookProgram,
                quote
            )

        return {
            instructions: [
                ...createConfigInstructions,
                ...createPoolInstructions,
            ],
        }
    }

    /**
     * Build the config creation and the pool creation, with the first buy
     * appended to the pool transaction, as the instructions of two
     * transactions the caller can send separately or bundle.
     */
    async createConfigAndPoolWithFirstBuy(
        params: CreateConfigAndPoolWithFirstBuyParams
    ): Promise<{
        createConfigInstructions: Instruction[]
        createPoolWithFirstBuyInstructions: Instruction[]
    }> {
        const {
            config,
            feeClaimer,
            leftoverReceiver,
            quoteMint,
            payer,
            preCreatePoolParam,
            firstBuyParam,
            tokenBadge,
            transferFeeParameters = null,
            ...configParam
        } = params

        const { instructions: createConfigInstructions, quote } =
            await this.buildCreateConfig2({
                configParam,
                config,
                feeClaimer,
                leftoverReceiver,
                payer,
                quoteMint,
                tokenBadge,
                transferFeeParameters,
            })
        const createPoolWithFirstBuyInstructions = await this.buildCreatePool(
            { ...preCreatePoolParam, config: config.address, payer },
            params.tokenType,
            quote
        )

        if (firstBuyParam && firstBuyParam.buyAmount > 0n) {
            createPoolWithFirstBuyInstructions.push(
                ...(await this.buildSwapBuy(
                    firstBuyParam,
                    preCreatePoolParam.baseMint.address,
                    config.address,
                    params.tokenType,
                    quote,
                    configParam.enableFirstSwapWithMinFee
                ))
            )
        }

        return { createConfigInstructions, createPoolWithFirstBuyInstructions }
    }

    /** createConfigAndPoolWithFirstBuy for a transfer-hook config. */
    async createConfigAndPoolWithFirstBuyWithTransferHook(
        params: CreateConfigAndPoolWithFirstBuyWithTransferHookParams
    ): Promise<{
        createConfigInstructions: Instruction[]
        createPoolWithFirstBuyInstructions: Instruction[]
    }> {
        const {
            config,
            feeClaimer,
            leftoverReceiver,
            quoteMint,
            transferHookProgram,
            payer,
            preCreatePoolParam,
            firstBuyParam,
            tokenBadge,
            ...configParam
        } = params

        const { instructions: createConfigInstructions, quote } =
            await this.buildCreateConfigWithTransferHook({
                configParam,
                config,
                feeClaimer,
                leftoverReceiver,
                payer,
                quoteMint,
                tokenBadge,
                transferHookProgram,
            })
        const createPoolWithFirstBuyInstructions =
            await this.buildCreatePoolWithTransferHook(
                { ...preCreatePoolParam, config: config.address, payer },
                transferHookProgram,
                quote
            )

        if (firstBuyParam && firstBuyParam.buyAmount > 0n) {
            createPoolWithFirstBuyInstructions.push(
                ...(await this.buildSwap2WithTransferHookBuy(
                    firstBuyParam,
                    preCreatePoolParam.baseMint.address,
                    config.address,
                    quote,
                    configParam.enableFirstSwapWithMinFee
                ))
            )
        }

        return { createConfigInstructions, createPoolWithFirstBuyInstructions }
    }

    async createPartnerMetadata(
        params: CreatePartnerMetadataParams
    ): Promise<{ instructions: Instruction[] }> {
        const { name, website, logo, feeClaimer, payer } = params
        const { eventAuthority, program } = await this.programAccounts()

        return {
            instructions: [
                getCreatePartnerMetadataInstruction({
                    partnerMetadata: await derivePartnerMetadata(
                        feeClaimer.address
                    ),
                    payer,
                    feeClaimer,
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

    private async buildClaimTradingFee(
        params: ClaimPartnerTradingFeeToReceiverParams,
        transferHook: boolean
    ): Promise<{ instructions: Instruction[] }> {
        const { feeClaimer, maxBaseAmount, maxQuoteAmount } = params
        const { accounts, config, hook, preInstructions, postInstructions } =
            await this.prepareTradingFeeClaim({
                payer: params.payer,
                feeReceiver: params.receiver,
                claimer: feeClaimer,
                pool: params.pool,
                transferHook,
                transferHookMethod: 'claimPartnerTradingFee2',
            })
        const instructionAccounts = { ...accounts, config, feeClaimer }

        if (!hook) {
            return {
                instructions: [
                    ...preInstructions,
                    getClaimTradingFeeInstruction({
                        ...instructionAccounts,
                        maxAmountA: maxBaseAmount,
                        maxAmountB: maxQuoteAmount,
                    }),
                    ...postInstructions,
                ],
            }
        }
        return {
            instructions: [
                ...preInstructions,
                withRemainingAccounts(
                    getClaimTradingFee2Instruction({
                        ...instructionAccounts,
                        maxAmountA: maxBaseAmount,
                        maxAmountB: maxQuoteAmount,
                        transferHookAccountsInfo: hook.info,
                    }),
                    hook.accounts
                ),
                ...postInstructions,
            ],
        }
    }

    /**
     * Build a transaction that claims partner trading fees to receiver, or to
     * feeClaimer when no receiver is given. A native SOL fee is unwrapped to
     * receiver through a temporary account derived from feeClaimer.
     */
    async claimPartnerTradingFee(
        params: ClaimPartnerTradingFeeParams
    ): Promise<{ instructions: Instruction[] }> {
        return this.buildClaimTradingFee(
            {
                ...params,
                receiver: params.receiver ?? params.feeClaimer.address,
            },
            false
        )
    }

    /** claimPartnerTradingFee with a required receiver. */
    async claimPartnerTradingFeeToReceiver(
        params: ClaimPartnerTradingFeeToReceiverParams
    ): Promise<{ instructions: Instruction[] }> {
        return this.buildClaimTradingFee(params, false)
    }

    /** claimPartnerTradingFeeToReceiver for a pool whose base mint has a transfer hook. */
    async claimPartnerTradingFee2(
        params: ClaimPartnerTradingFeeToReceiverParams
    ): Promise<{ instructions: Instruction[] }> {
        return this.buildClaimTradingFee(params, true)
    }

    async partnerWithdrawSurplus(
        params: PartnerWithdrawSurplusParams
    ): Promise<{ instructions: Instruction[] }> {
        const { pool, feeClaimer } = params
        const { accounts, preInstructions, postInstructions } =
            await this.resolveWithdrawAccounts(pool, feeClaimer)

        return {
            instructions: [
                ...preInstructions,
                getPartnerWithdrawSurplusInstruction({
                    ...accounts,
                    feeClaimer,
                }),
                ...postInstructions,
            ],
        }
    }

    async partnerWithdrawMigrationFee(
        params: WithdrawMigrationFeeParams
    ): Promise<{ instructions: Instruction[] }> {
        return {
            instructions: await this.buildWithdrawMigrationFee(
                'partner',
                params.pool,
                params.sender
            ),
        }
    }

    /** Build a transaction that claims the partner pool creation fee; the config's feeClaimer signs. */
    async claimPartnerPoolCreationFee(
        params: ClaimPartnerPoolCreationFeeParams
    ): Promise<{ instructions: Instruction[] }> {
        const { pool, feeClaimer, feeReceiver } = params
        const virtualPool = await this.state.getPool(pool)
        if (!virtualPool) {
            throw new Error(`Pool not found: ${pool}`)
        }
        const { eventAuthority, program } = await this.programAccounts()

        return {
            instructions: [
                getClaimPartnerPoolCreationFeeInstruction({
                    config: virtualPool.poolState.config,
                    pool,
                    feeClaimer,
                    feeReceiver,
                    eventAuthority,
                    program,
                }),
            ],
        }
    }
}
