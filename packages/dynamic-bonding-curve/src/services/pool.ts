import type { Address, Instruction, TransactionSigner } from '@solana/kit'
import {
    DynamicBondingCurveProgram,
    type TransferHookTransfer,
} from './program'
import {
    AccountsType,
    getSwap2Instruction,
    getSwap2WithTransferHookInstruction,
    getSwapInstruction,
} from '../generated/dynamic-bonding-curve'
import {
    BaseFeeMode,
    SwapMode,
    TradeDirection,
    type SimulatedQuoteFromInputAmountParams,
    type SimulatedQuoteFromOutputAmountParams,
    type Swap2Params,
    type SwapParams,
    type SwapQuote2Params,
    type SwapQuote2Result,
    type SwapQuoteParams,
    type SwapQuoteResult,
} from '../types'
import { validateSwapAmount } from '../helpers/validation'
import {
    getQuoteFromInputAmount,
    getQuoteFromOutputAmount,
} from '../helpers/quoteSwap'
import { getFeeMode } from '../math/feeMath'
import {
    swapQuote,
    swapQuoteExactIn,
    swapQuoteExactOut,
    swapQuotePartialFill,
} from '../math/swapQuote'
import { prepareSwapAccounts } from '../helpers/swap'
import { withRemainingAccounts } from '../helpers/instructions'

export class PoolService extends DynamicBondingCurveProgram {
    /**
     * Pool state, token accounts and the instruction accounts shared by the
     * swap builders. Wraps SOL on the input side and unwraps it after the swap
     * when either side is SOL. A SOL output reaches `receiver` as SOL.
     */
    private async prepareSwap(params: {
        pool: Address
        owner: TransactionSigner
        payer?: TransactionSigner
        receiver?: Address
        referralTokenAccount: Address | null
        swapBaseForQuote: boolean
        amountIn: bigint
        wrapAmount: bigint
        transferHook: boolean
    }) {
        const { pool, owner, swapBaseForQuote, referralTokenAccount } = params
        validateSwapAmount(params.amountIn)

        const { virtualPool, poolConfigState, isTransferHookPool } =
            await this.getPoolWithConfig(pool)
        if (isTransferHookPool !== params.transferHook) {
            throw new Error(
                isTransferHookPool
                    ? 'Pool uses a transfer hook, use swap2WithTransferHook'
                    : 'Pool does not use a transfer hook, use swap2'
            )
        }

        // The program only reads the sysvar when the rate limiter applies, but
        // accepts it whenever it is passed, so no clock read is needed here.
        const mayBeRateLimited =
            poolConfigState.poolFees.baseFee.baseFeeMode ===
                BaseFeeMode.RateLimiter && !swapBaseForQuote
        const { inputMint, outputMint, inputTokenProgram, outputTokenProgram } =
            this.prepareSwapParams(
                swapBaseForQuote,
                virtualPool.poolState,
                poolConfigState
            )
        const swapAccounts = await prepareSwapAccounts({
            rpc: this.rpc,
            payer: params.payer ?? owner,
            inputOwner: owner,
            outputOwner: params.receiver ?? owner.address,
            unwrapAuthority: owner,
            inputMint,
            outputMint,
            inputTokenProgram,
            outputTokenProgram,
            wrapAmount: params.wrapAmount,
            includeInstructionSysvar:
                mayBeRateLimited ||
                Boolean(poolConfigState.enableFirstSwapWithMinFee),
        })

        return {
            virtualPool,
            poolConfigState,
            ...swapAccounts,
            accounts: {
                ...(await this.programAccounts()),
                baseMint: virtualPool.poolState.baseMint,
                quoteMint: poolConfigState.quoteMint,
                pool,
                baseVault: virtualPool.poolState.baseVault,
                quoteVault: virtualPool.poolState.quoteVault,
                config: virtualPool.poolState.config,
                referralTokenAccount: referralTokenAccount ?? undefined,
                inputTokenAccount: swapAccounts.inputTokenAccount,
                outputTokenAccount: swapAccounts.outputTokenAccount,
                payer: owner,
                tokenBaseProgram: swapBaseForQuote
                    ? inputTokenProgram
                    : outputTokenProgram,
                tokenQuoteProgram: swapBaseForQuote
                    ? outputTokenProgram
                    : inputTokenProgram,
            },
        }
    }

    private swap2Amounts(params: Swap2Params): {
        amount0: bigint
        amount1: bigint
        wrapAmount: bigint
    } {
        if (params.swapMode === SwapMode.ExactOut) {
            return {
                amount0: params.amountOut,
                amount1: params.maximumAmountIn,
                wrapAmount: params.maximumAmountIn,
            }
        }
        return {
            amount0: params.amountIn,
            amount1: params.minimumAmountOut,
            wrapAmount: params.amountIn,
        }
    }

    /** Build an exact-in swap transaction for an existing pool. */
    async swap(params: SwapParams): Promise<{ instructions: Instruction[] }> {
        const { amountIn, minimumAmountOut } = params
        const {
            accounts,
            preInstructions,
            postInstructions,
            remainingAccounts,
        } = await this.prepareSwap({
            ...params,
            amountIn,
            wrapAmount: amountIn,
            transferHook: false,
        })

        return {
            instructions: [
                ...preInstructions,
                withRemainingAccounts(
                    getSwapInstruction({
                        ...accounts,
                        params: { amountIn, minimumAmountOut },
                    }),
                    remainingAccounts
                ),
                ...postInstructions,
            ],
        }
    }

    /**
     * Build a swap transaction in SwapMode.ExactIn, SwapMode.PartialFill or
     * SwapMode.ExactOut. Exact-out takes amountOut and maximumAmountIn; the
     * other modes take amountIn and minimumAmountOut.
     */
    async swap2(params: Swap2Params): Promise<{ instructions: Instruction[] }> {
        const { amount0, amount1, wrapAmount } = this.swap2Amounts(params)
        const {
            accounts,
            preInstructions,
            postInstructions,
            remainingAccounts,
        } = await this.prepareSwap({
            ...params,
            amountIn: amount0,
            wrapAmount,
            transferHook: false,
        })

        return {
            instructions: [
                ...preInstructions,
                withRemainingAccounts(
                    getSwap2Instruction({
                        ...accounts,
                        params: { amount0, amount1, swapMode: params.swapMode },
                    }),
                    remainingAccounts
                ),
                ...postInstructions,
            ],
        }
    }

    /** swap2 for a pool whose base mint has a transfer hook. */
    async swap2WithTransferHook(
        params: Swap2Params
    ): Promise<{ instructions: Instruction[] }> {
        const { swapBaseForQuote, owner, referralTokenAccount } = params
        const { amount0, amount1, wrapAmount } = this.swap2Amounts(params)
        const {
            virtualPool,
            poolConfigState,
            accounts,
            preInstructions,
            postInstructions,
            remainingAccounts,
        } = await this.prepareSwap({
            ...params,
            amountIn: amount0,
            wrapAmount,
            transferHook: true,
        })

        const { poolAuthority } = await this.programAccounts()
        const baseVault = virtualPool.poolState.baseVault
        const transferHookTransfers: TransferHookTransfer[] = [
            swapBaseForQuote
                ? {
                      accountsType: AccountsType.TransferHookBase,
                      source: accounts.inputTokenAccount,
                      destination: baseVault,
                      authority: owner.address,
                  }
                : {
                      accountsType: AccountsType.TransferHookBase,
                      source: baseVault,
                      destination: accounts.outputTokenAccount,
                      authority: poolAuthority,
                      recipient: params.receiver ?? owner.address,
                  },
        ]
        if (
            referralTokenAccount != null &&
            getFeeMode(
                poolConfigState.collectFeeMode,
                swapBaseForQuote
                    ? TradeDirection.BaseToQuote
                    : TradeDirection.QuoteToBase,
                true
            ).feesOnBaseToken
        ) {
            transferHookTransfers.push({
                accountsType: AccountsType.TransferHookBaseReferral,
                source: baseVault,
                destination: referralTokenAccount,
                authority: poolAuthority,
            })
        }
        const transferHookAccounts =
            await this.getRemainingAccountsForTransferHook(
                virtualPool.poolState.baseMint,
                transferHookTransfers
            )
        remainingAccounts.push(...transferHookAccounts.accounts)

        return {
            instructions: [
                ...preInstructions,
                withRemainingAccounts(
                    getSwap2WithTransferHookInstruction({
                        ...accounts,
                        params: { amount0, amount1, swapMode: params.swapMode },
                        transferHookAccountsInfo: transferHookAccounts.info,
                    }),
                    remainingAccounts
                ),
                ...postInstructions,
            ],
        }
    }

    /** Quote an exact-in swap for the original swap instruction. */
    swapQuote(params: SwapQuoteParams): SwapQuoteResult {
        return swapQuote(
            params.virtualPool,
            params.config,
            params.swapBaseForQuote,
            params.amountIn,
            params.slippageBps,
            params.hasReferral ?? false,
            params.currentPoint,
            params.eligibleForFirstSwapWithMinFee ?? false,
            params
        )
    }

    /**
     * Quote an existing pool in SwapMode.ExactIn, SwapMode.PartialFill or
     * SwapMode.ExactOut. currentPoint is the current chain slot or time. The
     * result carries minimumAmountOut, or maximumAmountIn for exact-out, ready
     * for swap2.
     */
    swapQuote2(
        params: SwapQuote2Params & {
            swapMode: SwapMode.ExactIn | SwapMode.PartialFill
        }
    ): SwapQuote2Result & { minimumAmountOut: bigint }
    swapQuote2(
        params: SwapQuote2Params & { swapMode: SwapMode.ExactOut }
    ): SwapQuote2Result & { maximumAmountIn: bigint }
    swapQuote2(params: SwapQuote2Params): SwapQuote2Result
    swapQuote2(params: SwapQuote2Params): SwapQuote2Result {
        const {
            virtualPool,
            config,
            swapBaseForQuote,
            hasReferral = false,
            eligibleForFirstSwapWithMinFee = false,
            currentPoint,
        } = params
        const slippageBps = params.slippageBps ?? 0

        if (params.swapMode === SwapMode.ExactOut) {
            return swapQuoteExactOut(
                virtualPool,
                config,
                swapBaseForQuote,
                params.amountOut,
                slippageBps,
                hasReferral,
                currentPoint,
                eligibleForFirstSwapWithMinFee,
                params
            )
        }

        const quote =
            params.swapMode === SwapMode.PartialFill
                ? swapQuotePartialFill
                : swapQuoteExactIn
        return quote(
            virtualPool,
            config,
            swapBaseForQuote,
            params.amountIn,
            slippageBps,
            hasReferral,
            currentPoint,
            eligibleForFirstSwapWithMinFee,
            params
        )
    }

    /** Quote a buildCurve result as its pool would be right after initialize_pool at currentPoint. */
    getQuoteFromInputAmount(
        params: SimulatedQuoteFromInputAmountParams
    ): SwapQuote2Result {
        return getQuoteFromInputAmount(params)
    }

    /** Exact-out counterpart of getQuoteFromInputAmount. */
    getQuoteFromOutputAmount(
        params: SimulatedQuoteFromOutputAmountParams
    ): SwapQuote2Result {
        return getQuoteFromOutputAmount(params)
    }
}
