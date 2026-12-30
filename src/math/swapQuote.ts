import { SafeMath } from './safeMath'
import {
    getDeltaAmountBaseUnsigned,
    getDeltaAmountBaseUnsigned256,
    getDeltaAmountQuoteUnsigned,
    getDeltaAmountQuoteUnsigned256,
    getNextSqrtPriceFromInput,
    getNextSqrtPriceFromOutput,
} from './curve'
import {
    getTotalFeeNumeratorFromIncludedFeeAmount,
    getTotalFeeNumeratorFromExcludedFeeAmount,
    getIncludedFeeAmount,
    splitFees,
    getFeeOnAmount,
    getFeeMode,
    getMinBaseFeeNumerator,
} from './feeMath'
import {
    Rounding,
    TradeDirection,
    type FeeMode,
    type QuotePoolConfig,
    type QuoteTransferFees,
    type QuoteVirtualPool,
    type SwapAmount,
    type SwapQuote2Result,
    type SwapQuoteResult,
    type SwapResult,
    type SwapResult2,
} from '../types'
import {
    calculateTransferFeeExcludedAmount,
    calculateTransferFeeIncludedAmount,
    resolveSwapTransferFees,
} from './transferFee'
import { MAX_BASIS_POINT } from '../constants'
import { ProgramError } from './errors'
import { requireU64 } from './bounds'

export type SwapAmountFromOutput = {
    amountIn: bigint
    nextSqrtPrice: bigint
}

type SwapFees = {
    tradingFee: bigint
    protocolFee: bigint
    referralFee: bigint
}

type Curve = Pick<QuotePoolConfig, 'curve' | 'sqrtStartPrice'>

const NO_FEES: SwapFees = {
    tradingFee: 0n,
    protocolFee: 0n,
    referralFee: 0n,
}

function assertSlippageBps(slippageBps: number): void {
    if (slippageBps < 0 || slippageBps > MAX_BASIS_POINT) {
        throw new Error(`slippageBps must be between 0 and ${MAX_BASIS_POINT}`)
    }
}

// slippageBps can carry a fraction, so the factor is scaled to an integer.
const SLIPPAGE_SCALE = 1_000_000

function scaleByBps(amount: bigint, bps: number): bigint {
    return (
        (amount * BigInt(Math.round(bps * SLIPPAGE_SCALE))) /
        BigInt(MAX_BASIS_POINT * SLIPPAGE_SCALE)
    )
}

function minimumAmountOutWithSlippage(
    amount: bigint,
    slippageBps: number
): bigint {
    assertSlippageBps(slippageBps)
    return scaleByBps(amount, MAX_BASIS_POINT - slippageBps)
}

function maximumAmountInWithSlippage(
    amount: bigint,
    slippageBps: number
): bigint {
    assertSlippageBps(slippageBps)
    return scaleByBps(amount, MAX_BASIS_POINT + slippageBps)
}

// the caller still has to bundle the swap after initialize pool in the same transaction, without CPI
function isFirstSwapWithMinFee(
    virtualPool: QuoteVirtualPool,
    config: QuotePoolConfig,
    hasReferral: boolean,
    eligibleForFirstSwapWithMinFee: boolean
): boolean {
    return (
        eligibleForFirstSwapWithMinFee &&
        !hasReferral &&
        config.enableFirstSwapWithMinFee === 1 &&
        virtualPool.poolState.hasSwap === 0
    )
}

function beginSwapQuote(
    virtualPool: QuoteVirtualPool,
    config: QuotePoolConfig,
    swapBaseForQuote: boolean,
    amount: bigint,
    hasReferral: boolean,
    transferFees?: QuoteTransferFees
) {
    if (amount === 0n) {
        throw new Error(ProgramError.AmountIsZero)
    }
    if (virtualPool.poolState.quoteReserve >= config.migrationQuoteThreshold) {
        throw new Error(ProgramError.PoolIsCompleted)
    }

    const tradeDirection = swapBaseForQuote
        ? TradeDirection.BaseToQuote
        : TradeDirection.QuoteToBase

    return {
        tradeDirection,
        feeMode: getFeeMode(config.collectFeeMode, tradeDirection, hasReferral),
        ...resolveSwapTransferFees(config, swapBaseForQuote, transferFees),
    }
}

/** The total fee numerator for a swap, or the minimum base fee for an eligible first swap. */
function tradeFeeNumerator(
    virtualPool: QuoteVirtualPool,
    config: QuotePoolConfig,
    currentPoint: bigint,
    tradeDirection: TradeDirection,
    amount: bigint,
    amountExcludesFee: boolean,
    eligibleForFirstSwapWithMinFee: boolean
): bigint {
    if (eligibleForFirstSwapWithMinFee) {
        return getMinBaseFeeNumerator(config.poolFees)
    }
    const totalFeeNumerator = amountExcludesFee
        ? getTotalFeeNumeratorFromExcludedFeeAmount
        : getTotalFeeNumeratorFromIncludedFeeAmount
    return totalFeeNumerator(
        config.poolFees,
        virtualPool.poolState.volatilityTracker,
        currentPoint,
        virtualPool.poolState.activationPoint,
        amount,
        tradeDirection
    )
}

function takeFee(
    feeNumerator: bigint,
    includedFeeAmount: bigint,
    hasReferral: boolean
): { amount: bigint; fees: SwapFees } {
    const { amount, ...fees } = getFeeOnAmount(
        feeNumerator,
        includedFeeAmount,
        hasReferral
    )
    return { amount, fees }
}

function addFee(
    feeNumerator: bigint,
    excludedFeeAmount: bigint,
    hasReferral: boolean
): { amount: bigint; fees: SwapFees } {
    const [amount, feeAmount] = getIncludedFeeAmount(
        feeNumerator,
        excludedFeeAmount
    )
    const [tradingFee, protocolFee, referralFee] = splitFees(
        feeAmount,
        hasReferral
    )
    return { amount, fees: { tradingFee, protocolFee, referralFee } }
}

function swapFromInput(
    virtualPool: QuoteVirtualPool,
    config: QuotePoolConfig,
    tradeDirection: TradeDirection,
    amountIn: bigint
): SwapAmount {
    return tradeDirection === TradeDirection.BaseToQuote
        ? calculateBaseToQuoteFromAmountIn(
              config,
              virtualPool.poolState.sqrtPrice,
              amountIn
          )
        : calculateQuoteToBaseFromAmountIn(
              config,
              virtualPool.poolState.sqrtPrice,
              amountIn,
              config.migrationSqrtPrice
          )
}

/**
 * The program's get_swap_result_from_exact_input.
 * `eligibleForFirstSwapWithMinFee` is applied as given, so the caller must
 * gate it the way swapQuote2 does: min-fee mode enabled on the config, no
 * referral, and the pool has not swapped yet.
 */
export function getSwapResultFromExactInput(
    virtualPool: QuoteVirtualPool,
    config: QuotePoolConfig,
    amountIn: bigint,
    feeMode: FeeMode,
    tradeDirection: TradeDirection,
    currentPoint: bigint,
    eligibleForFirstSwapWithMinFee: boolean
): SwapResult2 {
    const feeNumerator = tradeFeeNumerator(
        virtualPool,
        config,
        currentPoint,
        tradeDirection,
        amountIn,
        false,
        eligibleForFirstSwapWithMinFee
    )

    let fees = NO_FEES
    let actualAmountIn = amountIn
    if (feeMode.feesOnInput) {
        ;({ amount: actualAmountIn, fees } = takeFee(
            feeNumerator,
            amountIn,
            feeMode.hasReferral
        ))
    }

    const { outputAmount, nextSqrtPrice, amountLeft } = swapFromInput(
        virtualPool,
        config,
        tradeDirection,
        actualAmountIn
    )
    if (amountLeft !== 0n) {
        throw new Error(ProgramError.InsufficientLiquidity)
    }

    let actualAmountOut = outputAmount
    if (!feeMode.feesOnInput) {
        ;({ amount: actualAmountOut, fees } = takeFee(
            feeNumerator,
            outputAmount,
            feeMode.hasReferral
        ))
    }

    return {
        amountLeft,
        includedFeeInputAmount: amountIn,
        excludedFeeInputAmount: actualAmountIn,
        outputAmount: actualAmountOut,
        nextSqrtPrice,
        ...fees,
    }
}

/**
 * An exact-in swap result mapped to the legacy SwapResult shape.
 *
 * @deprecated Use swapQuote2.
 */
export function getSwapResult(
    virtualPool: QuoteVirtualPool,
    config: QuotePoolConfig,
    amountIn: bigint,
    feeMode: FeeMode,
    tradeDirection: TradeDirection,
    currentPoint: bigint,
    eligibleForFirstSwapWithMinFee: boolean
): SwapResult {
    const result = getSwapResultFromExactInput(
        virtualPool,
        config,
        amountIn,
        feeMode,
        tradeDirection,
        currentPoint,
        eligibleForFirstSwapWithMinFee
    )
    return {
        actualInputAmount: result.excludedFeeInputAmount,
        outputAmount: result.outputAmount,
        nextSqrtPrice: result.nextSqrtPrice,
        tradingFee: result.tradingFee,
        protocolFee: result.protocolFee,
        referralFee: result.referralFee,
    }
}

/**
 * The program's get_swap_result_from_partial_input.
 * `eligibleForFirstSwapWithMinFee` is applied as given, so the caller must
 * gate it the way swapQuote2 does: min-fee mode enabled on the config, no
 * referral, and the pool has not swapped yet.
 */
export function getSwapResultFromPartialInput(
    virtualPool: QuoteVirtualPool,
    config: QuotePoolConfig,
    amountIn: bigint,
    feeMode: FeeMode,
    tradeDirection: TradeDirection,
    currentPoint: bigint,
    eligibleForFirstSwapWithMinFee: boolean
): SwapResult2 {
    const feeNumerator = tradeFeeNumerator(
        virtualPool,
        config,
        currentPoint,
        tradeDirection,
        amountIn,
        false,
        eligibleForFirstSwapWithMinFee
    )

    let fees = NO_FEES
    let actualAmountIn = amountIn
    if (feeMode.feesOnInput) {
        ;({ amount: actualAmountIn, fees } = takeFee(
            feeNumerator,
            amountIn,
            feeMode.hasReferral
        ))
    }

    const { outputAmount, nextSqrtPrice, amountLeft } = swapFromInput(
        virtualPool,
        config,
        tradeDirection,
        actualAmountIn
    )

    // when the curve runs out, the fee is recomputed on the part that was swapped
    let includedFeeInputAmount = amountIn
    if (amountLeft !== 0n) {
        actualAmountIn = SafeMath.sub(actualAmountIn, amountLeft)
        if (feeMode.feesOnInput) {
            const partialFeeNumerator = tradeFeeNumerator(
                virtualPool,
                config,
                currentPoint,
                tradeDirection,
                actualAmountIn,
                true,
                eligibleForFirstSwapWithMinFee
            )
            ;({ amount: includedFeeInputAmount, fees } = addFee(
                partialFeeNumerator,
                actualAmountIn,
                feeMode.hasReferral
            ))
        } else {
            includedFeeInputAmount = actualAmountIn
        }
    }

    let actualAmountOut = outputAmount
    if (!feeMode.feesOnInput) {
        ;({ amount: actualAmountOut, fees } = takeFee(
            feeNumerator,
            outputAmount,
            feeMode.hasReferral
        ))
    }

    return {
        amountLeft,
        includedFeeInputAmount,
        excludedFeeInputAmount: actualAmountIn,
        outputAmount: actualAmountOut,
        nextSqrtPrice,
        ...fees,
    }
}

/**
 * The program's get_swap_result_from_exact_output.
 * `eligibleForFirstSwapWithMinFee` is applied as given, so the caller must
 * gate it the way swapQuote2 does: min-fee mode enabled on the config, no
 * referral, and the pool has not swapped yet.
 */
export function getSwapResultFromExactOutput(
    virtualPool: QuoteVirtualPool,
    config: QuotePoolConfig,
    amountOut: bigint,
    feeMode: FeeMode,
    tradeDirection: TradeDirection,
    currentPoint: bigint,
    eligibleForFirstSwapWithMinFee: boolean
): SwapResult2 {
    let fees = NO_FEES
    let includedFeeOutAmount = amountOut
    if (!feeMode.feesOnInput) {
        const feeNumerator = tradeFeeNumerator(
            virtualPool,
            config,
            currentPoint,
            tradeDirection,
            amountOut,
            true,
            eligibleForFirstSwapWithMinFee
        )
        ;({ amount: includedFeeOutAmount, fees } = addFee(
            feeNumerator,
            amountOut,
            feeMode.hasReferral
        ))
    }

    const { amountIn, nextSqrtPrice } =
        tradeDirection === TradeDirection.BaseToQuote
            ? calculateBaseToQuoteFromAmountOut(
                  config,
                  virtualPool.poolState.sqrtPrice,
                  includedFeeOutAmount
              )
            : calculateQuoteToBaseFromAmountOut(
                  config,
                  virtualPool.poolState.sqrtPrice,
                  includedFeeOutAmount
              )
    if (nextSqrtPrice > config.migrationSqrtPrice) {
        throw new Error(ProgramError.InsufficientLiquidity)
    }

    let includedFeeInputAmount = amountIn
    if (feeMode.feesOnInput) {
        const feeNumerator = tradeFeeNumerator(
            virtualPool,
            config,
            currentPoint,
            tradeDirection,
            amountIn,
            true,
            eligibleForFirstSwapWithMinFee
        )
        ;({ amount: includedFeeInputAmount, fees } = addFee(
            feeNumerator,
            amountIn,
            feeMode.hasReferral
        ))
    }

    return {
        amountLeft: 0n,
        includedFeeInputAmount,
        excludedFeeInputAmount: amountIn,
        outputAmount: amountOut,
        nextSqrtPrice,
        ...fees,
    }
}

// The curve array keeps 20 points for pools created before the 16-point
// limit; unused points are zero and skipped.

/** Quote received for amountIn base, walking the curve down from currentSqrtPrice. */
export function calculateBaseToQuoteFromAmountIn(
    configState: Curve,
    currentSqrtPrice: bigint,
    amountIn: bigint
): SwapAmount {
    let totalOutputAmount = 0n
    let sqrtPrice = currentSqrtPrice
    let amountLeft = amountIn

    for (let i = configState.curve.length - 2; i >= 0; i--) {
        const point = configState.curve[i]
        const liquidity = configState.curve[i + 1].liquidity
        if (point.sqrtPrice === 0n || point.liquidity === 0n) {
            continue
        }
        if (point.sqrtPrice >= sqrtPrice) {
            continue
        }

        const maxAmountIn = getDeltaAmountBaseUnsigned256(
            point.sqrtPrice,
            sqrtPrice,
            liquidity,
            Rounding.Up
        )
        if (amountLeft < maxAmountIn) {
            const nextSqrtPrice = getNextSqrtPriceFromInput(
                sqrtPrice,
                liquidity,
                amountLeft,
                true
            )
            totalOutputAmount = requireU64(
                totalOutputAmount +
                    getDeltaAmountQuoteUnsigned(
                        nextSqrtPrice,
                        sqrtPrice,
                        liquidity,
                        Rounding.Down
                    )
            )
            sqrtPrice = nextSqrtPrice
            amountLeft = 0n
            break
        }

        totalOutputAmount = requireU64(
            totalOutputAmount +
                getDeltaAmountQuoteUnsigned(
                    point.sqrtPrice,
                    sqrtPrice,
                    liquidity,
                    Rounding.Down
                )
        )
        sqrtPrice = point.sqrtPrice
        amountLeft = SafeMath.sub(amountLeft, requireU64(maxAmountIn))
    }

    // the first segment runs down to sqrtStartPrice
    if (amountLeft !== 0n) {
        const liquidity = configState.curve[0].liquidity
        let nextSqrtPrice = getNextSqrtPriceFromInput(
            sqrtPrice,
            liquidity,
            amountLeft,
            true
        )
        if (nextSqrtPrice < configState.sqrtStartPrice) {
            nextSqrtPrice = configState.sqrtStartPrice
            amountLeft = SafeMath.sub(
                amountLeft,
                getDeltaAmountBaseUnsigned(
                    nextSqrtPrice,
                    sqrtPrice,
                    liquidity,
                    Rounding.Up
                )
            )
        } else {
            amountLeft = 0n
        }
        totalOutputAmount = requireU64(
            totalOutputAmount +
                getDeltaAmountQuoteUnsigned(
                    nextSqrtPrice,
                    sqrtPrice,
                    liquidity,
                    Rounding.Down
                )
        )
        sqrtPrice = nextSqrtPrice
    }

    return {
        amountLeft,
        outputAmount: totalOutputAmount,
        nextSqrtPrice: sqrtPrice,
    }
}

/** Base received for amountIn quote, walking the curve up to stopSqrtPrice. */
export function calculateQuoteToBaseFromAmountIn(
    configState: Pick<QuotePoolConfig, 'curve'>,
    currentSqrtPrice: bigint,
    amountIn: bigint,
    stopSqrtPrice: bigint
): SwapAmount {
    let totalOutputAmount = 0n
    let sqrtPrice = currentSqrtPrice
    let amountLeft = amountIn

    for (const point of configState.curve) {
        if (point.sqrtPrice === 0n || point.liquidity === 0n) {
            break
        }
        const referenceSqrtPrice =
            stopSqrtPrice < point.sqrtPrice ? stopSqrtPrice : point.sqrtPrice
        if (referenceSqrtPrice <= sqrtPrice) {
            continue
        }

        const maxAmountIn = getDeltaAmountQuoteUnsigned256(
            sqrtPrice,
            referenceSqrtPrice,
            point.liquidity,
            Rounding.Up
        )
        if (amountLeft < maxAmountIn) {
            const nextSqrtPrice = getNextSqrtPriceFromInput(
                sqrtPrice,
                point.liquidity,
                amountLeft,
                false
            )
            totalOutputAmount = requireU64(
                totalOutputAmount +
                    getDeltaAmountBaseUnsigned(
                        sqrtPrice,
                        nextSqrtPrice,
                        point.liquidity,
                        Rounding.Down
                    )
            )
            sqrtPrice = nextSqrtPrice
            amountLeft = 0n
            break
        }

        totalOutputAmount = requireU64(
            totalOutputAmount +
                getDeltaAmountBaseUnsigned(
                    sqrtPrice,
                    referenceSqrtPrice,
                    point.liquidity,
                    Rounding.Down
                )
        )
        sqrtPrice = referenceSqrtPrice
        amountLeft = SafeMath.sub(amountLeft, requireU64(maxAmountIn))
        if (sqrtPrice === stopSqrtPrice) {
            break
        }
    }

    return {
        outputAmount: totalOutputAmount,
        nextSqrtPrice: sqrtPrice,
        amountLeft,
    }
}

/** Base needed for outAmount quote, walking the curve down from currentSqrtPrice. */
export function calculateBaseToQuoteFromAmountOut(
    configState: Curve,
    currentSqrtPrice: bigint,
    outAmount: bigint
): SwapAmountFromOutput {
    let sqrtPrice = currentSqrtPrice
    let amountLeft = outAmount
    let totalAmountIn = 0n

    for (let i = configState.curve.length - 2; i >= 0; i--) {
        const point = configState.curve[i]
        const liquidity = configState.curve[i + 1].liquidity
        if (point.sqrtPrice === 0n || point.liquidity === 0n) {
            continue
        }
        if (point.sqrtPrice >= sqrtPrice) {
            continue
        }

        const maxAmountOut = getDeltaAmountQuoteUnsigned256(
            point.sqrtPrice,
            sqrtPrice,
            liquidity,
            Rounding.Down
        )
        if (amountLeft < maxAmountOut) {
            const nextSqrtPrice = getNextSqrtPriceFromOutput(
                sqrtPrice,
                liquidity,
                amountLeft,
                true
            )
            totalAmountIn = requireU64(
                totalAmountIn +
                    getDeltaAmountBaseUnsigned(
                        nextSqrtPrice,
                        sqrtPrice,
                        liquidity,
                        Rounding.Up
                    )
            )
            sqrtPrice = nextSqrtPrice
            amountLeft = 0n
            break
        }

        totalAmountIn = requireU64(
            totalAmountIn +
                getDeltaAmountBaseUnsigned(
                    point.sqrtPrice,
                    sqrtPrice,
                    liquidity,
                    Rounding.Up
                )
        )
        sqrtPrice = point.sqrtPrice
        amountLeft = SafeMath.sub(amountLeft, requireU64(maxAmountOut))
    }

    if (amountLeft !== 0n) {
        const liquidity = configState.curve[0].liquidity
        const maxAmountOut = getDeltaAmountQuoteUnsigned256(
            configState.sqrtStartPrice,
            sqrtPrice,
            liquidity,
            Rounding.Down
        )
        if (amountLeft > maxAmountOut) {
            throw new Error(ProgramError.InsufficientLiquidity)
        }
        const nextSqrtPrice = getNextSqrtPriceFromOutput(
            sqrtPrice,
            liquidity,
            amountLeft,
            true
        )
        if (nextSqrtPrice < configState.sqrtStartPrice) {
            throw new Error(ProgramError.InsufficientLiquidity)
        }
        totalAmountIn = requireU64(
            totalAmountIn +
                getDeltaAmountBaseUnsigned(
                    nextSqrtPrice,
                    sqrtPrice,
                    liquidity,
                    Rounding.Up
                )
        )
        sqrtPrice = nextSqrtPrice
    }

    return { amountIn: totalAmountIn, nextSqrtPrice: sqrtPrice }
}

/** Quote needed for outAmount base, walking the curve up from currentSqrtPrice. */
export function calculateQuoteToBaseFromAmountOut(
    configState: Pick<QuotePoolConfig, 'curve'>,
    currentSqrtPrice: bigint,
    outAmount: bigint
): SwapAmountFromOutput {
    let totalInAmount = 0n
    let sqrtPrice = currentSqrtPrice
    let amountLeft = outAmount

    for (const point of configState.curve) {
        if (point.sqrtPrice === 0n || point.liquidity === 0n) {
            break
        }
        if (point.sqrtPrice <= sqrtPrice) {
            continue
        }

        const maxAmountOut = getDeltaAmountBaseUnsigned256(
            sqrtPrice,
            point.sqrtPrice,
            point.liquidity,
            Rounding.Down
        )
        if (amountLeft < maxAmountOut) {
            const nextSqrtPrice = getNextSqrtPriceFromOutput(
                sqrtPrice,
                point.liquidity,
                amountLeft,
                false
            )
            totalInAmount = requireU64(
                totalInAmount +
                    getDeltaAmountQuoteUnsigned(
                        sqrtPrice,
                        nextSqrtPrice,
                        point.liquidity,
                        Rounding.Up
                    )
            )
            sqrtPrice = nextSqrtPrice
            amountLeft = 0n
            break
        }

        totalInAmount = requireU64(
            totalInAmount +
                getDeltaAmountQuoteUnsigned(
                    sqrtPrice,
                    point.sqrtPrice,
                    point.liquidity,
                    Rounding.Up
                )
        )
        sqrtPrice = point.sqrtPrice
        amountLeft = SafeMath.sub(amountLeft, requireU64(maxAmountOut))
    }

    if (amountLeft !== 0n) {
        throw new Error(ProgramError.AmountLeftIsNotZero)
    }

    return { amountIn: totalInAmount, nextSqrtPrice: sqrtPrice }
}

/** Exact-in quote in the legacy SwapResult shape. */
export function swapQuote(
    virtualPool: QuoteVirtualPool,
    config: QuotePoolConfig,
    swapBaseForQuote: boolean,
    amountIn: bigint,
    slippageBps: number = 0,
    hasReferral: boolean,
    currentPoint: bigint,
    eligibleForFirstSwapWithMinFee: boolean,
    transferFees?: QuoteTransferFees
): SwapQuoteResult {
    const result = swapQuoteExactIn(
        virtualPool,
        config,
        swapBaseForQuote,
        amountIn,
        slippageBps,
        hasReferral,
        currentPoint,
        eligibleForFirstSwapWithMinFee,
        transferFees
    )
    return {
        actualInputAmount: result.excludedFeeInputAmount,
        outputAmount: result.outputAmount,
        nextSqrtPrice: result.nextSqrtPrice,
        tradingFee: result.tradingFee,
        protocolFee: result.protocolFee,
        referralFee: result.referralFee,
        minimumAmountOut: result.minimumAmountOut,
        includedTransferFeeAmountIn: result.includedTransferFeeAmountIn,
        excludedTransferFeeAmountOut: result.excludedTransferFeeAmountOut,
    }
}

/** Exact-in quote; amountIn includes any transfer fee on the input mint. */
export function swapQuoteExactIn(
    virtualPool: QuoteVirtualPool,
    config: QuotePoolConfig,
    swapBaseForQuote: boolean,
    amountIn: bigint,
    slippageBps: number = 0,
    hasReferral: boolean,
    currentPoint: bigint,
    eligibleForFirstSwapWithMinFee: boolean,
    transferFees?: QuoteTransferFees
): SwapQuote2Result & { minimumAmountOut: bigint } {
    const { tradeDirection, feeMode, input, output } = beginSwapQuote(
        virtualPool,
        config,
        swapBaseForQuote,
        amountIn,
        hasReferral,
        transferFees
    )
    const excludedAmountIn = calculateTransferFeeExcludedAmount(
        input,
        amountIn
    ).amount
    if (excludedAmountIn === 0n) {
        throw new Error(ProgramError.AmountIsZero)
    }

    const result = getSwapResultFromExactInput(
        virtualPool,
        config,
        excludedAmountIn,
        feeMode,
        tradeDirection,
        currentPoint,
        isFirstSwapWithMinFee(
            virtualPool,
            config,
            hasReferral,
            eligibleForFirstSwapWithMinFee
        )
    )
    const excludedAmountOut = calculateTransferFeeExcludedAmount(
        output,
        result.outputAmount
    ).amount

    return {
        ...result,
        minimumAmountOut: minimumAmountOutWithSlippage(
            excludedAmountOut,
            slippageBps
        ),
        includedTransferFeeAmountIn: amountIn,
        excludedTransferFeeAmountOut: excludedAmountOut,
    }
}

/** Partial-fill quote; the input the pool can take is reported in includedTransferFeeAmountIn. */
export function swapQuotePartialFill(
    virtualPool: QuoteVirtualPool,
    config: QuotePoolConfig,
    swapBaseForQuote: boolean,
    amountIn: bigint,
    slippageBps: number = 0,
    hasReferral: boolean,
    currentPoint: bigint,
    eligibleForFirstSwapWithMinFee: boolean,
    transferFees?: QuoteTransferFees
): SwapQuote2Result {
    const { tradeDirection, feeMode, input, output } = beginSwapQuote(
        virtualPool,
        config,
        swapBaseForQuote,
        amountIn,
        hasReferral,
        transferFees
    )
    const excludedAmountIn = calculateTransferFeeExcludedAmount(
        input,
        amountIn
    ).amount
    if (excludedAmountIn === 0n) {
        throw new Error(ProgramError.AmountIsZero)
    }

    const result = getSwapResultFromPartialInput(
        virtualPool,
        config,
        excludedAmountIn,
        feeMode,
        tradeDirection,
        currentPoint,
        isFirstSwapWithMinFee(
            virtualPool,
            config,
            hasReferral,
            eligibleForFirstSwapWithMinFee
        )
    )
    const includedAmountIn =
        result.amountLeft === 0n
            ? amountIn
            : calculateTransferFeeIncludedAmount(
                  input,
                  result.includedFeeInputAmount
              ).amount
    // a partial fill under an active rate limiter can reconstruct an input above amountIn
    if (includedAmountIn > amountIn) {
        throw new Error(ProgramError.ExceededInputAmount)
    }
    const excludedAmountOut = calculateTransferFeeExcludedAmount(
        output,
        result.outputAmount
    ).amount

    return {
        ...result,
        minimumAmountOut: minimumAmountOutWithSlippage(
            excludedAmountOut,
            slippageBps
        ),
        includedTransferFeeAmountIn: includedAmountIn,
        excludedTransferFeeAmountOut: excludedAmountOut,
    }
}

/** Exact-out quote; outAmount is what the user receives after any transfer fee on the output mint. */
export function swapQuoteExactOut(
    virtualPool: QuoteVirtualPool,
    config: QuotePoolConfig,
    swapBaseForQuote: boolean,
    outAmount: bigint,
    slippageBps: number = 0,
    hasReferral: boolean,
    currentPoint: bigint,
    eligibleForFirstSwapWithMinFee: boolean,
    transferFees?: QuoteTransferFees
): SwapQuote2Result {
    const { tradeDirection, feeMode, input, output } = beginSwapQuote(
        virtualPool,
        config,
        swapBaseForQuote,
        outAmount,
        hasReferral,
        transferFees
    )
    const includedAmountOut = calculateTransferFeeIncludedAmount(
        output,
        outAmount
    ).amount

    const result = getSwapResultFromExactOutput(
        virtualPool,
        config,
        includedAmountOut,
        feeMode,
        tradeDirection,
        currentPoint,
        isFirstSwapWithMinFee(
            virtualPool,
            config,
            hasReferral,
            eligibleForFirstSwapWithMinFee
        )
    )
    const includedAmountIn = calculateTransferFeeIncludedAmount(
        input,
        result.includedFeeInputAmount
    ).amount

    return {
        ...result,
        maximumAmountIn: maximumAmountInWithSlippage(
            includedAmountIn,
            slippageBps
        ),
        includedTransferFeeAmountIn: includedAmountIn,
        excludedTransferFeeAmountOut: outAmount,
    }
}
