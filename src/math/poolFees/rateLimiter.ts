import { mulDiv, sqrt, toNumerator } from '../utilsMath'
import { SafeMath } from '../safeMath'
import { FEE_DENOMINATOR, MAX_FEE_NUMERATOR, U64_MAX } from '../../constants'
import { Rounding, TradeDirection } from '../../types'
import { ProgramError } from '../errors'
import { getExcludedFeeAmount, getIncludedFeeAmount } from '../feeAmount'

/** The rate limiter only applies to quote-to-base swaps inside maxLimiterDuration after activation. */
export function isRateLimiterApplied(
    currentPoint: bigint,
    activationPoint: bigint,
    tradeDirection: TradeDirection,
    maxLimiterDuration: bigint,
    referenceAmount: bigint,
    feeIncrementBps: bigint
): boolean {
    if (
        isZeroRateLimiter(referenceAmount, maxLimiterDuration, feeIncrementBps)
    ) {
        return false
    }
    if (tradeDirection === TradeDirection.BaseToQuote) {
        return false
    }
    return currentPoint <= activationPoint + maxLimiterDuration
}

export function isZeroRateLimiter(
    referenceAmount: bigint,
    maxLimiterDuration: bigint,
    feeIncrementBps: bigint
): boolean {
    return (
        referenceAmount === 0n &&
        maxLimiterDuration === 0n &&
        feeIncrementBps === 0n
    )
}

export function isNonZeroRateLimiter(
    referenceAmount: bigint,
    maxLimiterDuration: bigint,
    feeIncrementBps: bigint
): boolean {
    return (
        referenceAmount !== 0n &&
        maxLimiterDuration !== 0n &&
        feeIncrementBps !== 0n
    )
}

/** Number of fee increments between the cliff fee and MAX_FEE_NUMERATOR. */
export function getMaxIndex(
    cliffFeeNumerator: bigint,
    feeIncrementBps: bigint
): bigint {
    const deltaNumerator = SafeMath.sub(
        BigInt(MAX_FEE_NUMERATOR),
        cliffFeeNumerator
    )
    return SafeMath.div(
        deltaNumerator,
        toNumerator(feeIncrementBps, BigInt(FEE_DENOMINATOR))
    )
}

/**
 * The amounts at which the fee reaches its maximum:
 * [excluded fee amount, included fee amount, whether the included amount overflowed u64].
 */
export function getCheckedAmounts(
    cliffFeeNumerator: bigint,
    referenceAmount: bigint,
    feeIncrementBps: bigint
): [bigint, bigint, boolean] {
    const maxIndex = getMaxIndex(cliffFeeNumerator, feeIncrementBps)
    const maxIndexInputAmount = (maxIndex + 1n) * referenceAmount
    const isOverflow = maxIndexInputAmount > U64_MAX
    const checkedIncludedFeeAmount = isOverflow ? U64_MAX : maxIndexInputAmount
    const checkedExcludedFeeAmount = getRateLimiterExcludedFeeAmount(
        cliffFeeNumerator,
        referenceAmount,
        feeIncrementBps,
        checkedIncludedFeeAmount
    )
    return [checkedExcludedFeeAmount, checkedIncludedFeeAmount, isOverflow]
}

/**
 * Fee numerator for an amount that excludes the fee. The included amount is
 * recovered from the excluded one, so this is not exact; the program only
 * requires the result to be at or above the cliff fee, and it leaves out the
 * dynamic fee.
 */
export function getFeeNumeratorFromExcludedAmount(
    cliffFeeNumerator: bigint,
    referenceAmount: bigint,
    feeIncrementBps: bigint,
    excludedFeeAmount: bigint
): bigint {
    const excludedFeeReferenceAmount = getRateLimiterExcludedFeeAmount(
        cliffFeeNumerator,
        referenceAmount,
        feeIncrementBps,
        referenceAmount
    )
    if (excludedFeeAmount <= excludedFeeReferenceAmount) {
        return cliffFeeNumerator
    }

    const [checkedExcludedFeeAmount, checkedIncludedFeeAmount, isOverflow] =
        getCheckedAmounts(cliffFeeNumerator, referenceAmount, feeIncrementBps)

    if (excludedFeeAmount === checkedExcludedFeeAmount) {
        return getFeeNumeratorFromIncludedAmount(
            cliffFeeNumerator,
            referenceAmount,
            feeIncrementBps,
            checkedIncludedFeeAmount
        )
    }

    let includedFeeAmount: bigint
    if (excludedFeeAmount < checkedExcludedFeeAmount) {
        // With x0 the reference amount, c the cliff fee, i the fee increment,
        // d the fee denominator and input_amount = x0 * (a + 1):
        //   fee = input_amount * (c + i * (input_amount / x0 - 1) / 2) / d
        //   ex  = input_amount - fee
        // which rearranges to the quadratic
        //   i * input_amount^2 - (2*d*x0 + i*x0 - 2*c*x0) * input_amount + 2*ex*d*x0 = 0
        // The smaller root is the input amount, because the larger one lies
        // past x0 * (max_index + 1), where the fee is already capped.
        const two = 2n
        const i = toNumerator(feeIncrementBps, BigInt(FEE_DENOMINATOR))
        const x0 = referenceAmount
        const d = BigInt(FEE_DENOMINATOR)
        const c = cliffFeeNumerator
        const y = two * d * x0 + i * x0 - two * c * x0
        const z = two * excludedFeeAmount * d * x0
        const discriminant = y * y - 4n * i * z
        const wholePeriodsInput = (y - sqrt(discriminant)) / (two * i)

        // the integer root falls short of ex; the remainder pays the fee of the next tier
        const aPlusOne = wholePeriodsInput / x0
        const excludedFeeRemainingAmount = SafeMath.sub(
            excludedFeeAmount,
            getRateLimiterExcludedFeeAmount(
                cliffFeeNumerator,
                referenceAmount,
                feeIncrementBps,
                wholePeriodsInput
            )
        )
        const [includedFeeRemainingAmount] = getIncludedFeeAmount(
            c + i * aPlusOne,
            excludedFeeRemainingAmount
        )
        includedFeeAmount = wholePeriodsInput + includedFeeRemainingAmount
    } else {
        if (isOverflow) {
            throw new Error(ProgramError.MathOverflow)
        }
        // past the checked amount every unit pays the maximum fee
        const excludedFeeRemainingAmount = SafeMath.sub(
            excludedFeeAmount,
            checkedExcludedFeeAmount
        )
        const [includedFeeRemainingAmount] = getIncludedFeeAmount(
            BigInt(MAX_FEE_NUMERATOR),
            excludedFeeRemainingAmount
        )
        includedFeeAmount =
            checkedIncludedFeeAmount + includedFeeRemainingAmount
    }

    const tradingFee = SafeMath.sub(includedFeeAmount, excludedFeeAmount)
    const feeNumerator = mulDiv(
        tradingFee,
        BigInt(FEE_DENOMINATOR),
        includedFeeAmount,
        Rounding.Up
    )
    if (feeNumerator < cliffFeeNumerator) {
        throw new Error(ProgramError.UndeterminedError)
    }
    return feeNumerator
}

/** Amount after the rate limiter fee for an amount that includes it. */
export function getRateLimiterExcludedFeeAmount(
    cliffFeeNumerator: bigint,
    referenceAmount: bigint,
    feeIncrementBps: bigint,
    includedFeeAmount: bigint
): bigint {
    const feeNumerator = getFeeNumeratorFromIncludedAmount(
        cliffFeeNumerator,
        referenceAmount,
        feeIncrementBps,
        includedFeeAmount
    )
    return getExcludedFeeAmount(feeNumerator, includedFeeAmount)[0]
}

/** The output of a swap of exactly the reference amount, which pays the cliff fee. */
export function getMaxOutAmountWithMinBaseFee(
    cliffFeeNumerator: bigint,
    referenceAmount: bigint,
    feeIncrementBps: bigint
): bigint {
    return getRateLimiterExcludedFeeAmount(
        cliffFeeNumerator,
        referenceAmount,
        feeIncrementBps,
        referenceAmount
    )
}

/**
 * Fee numerator for an amount that includes the fee. Each whole reference
 * amount above the first pays one more fee increment, up to the maximum fee.
 */
export function getFeeNumeratorFromIncludedAmount(
    cliffFeeNumerator: bigint,
    referenceAmount: bigint,
    feeIncrementBps: bigint,
    includedFeeAmount: bigint
): bigint {
    if (includedFeeAmount <= referenceAmount) {
        return cliffFeeNumerator
    }

    const c = cliffFeeNumerator
    const diff = includedFeeAmount - referenceAmount
    const a = diff / referenceAmount
    const b = diff % referenceAmount
    const maxIndex = getMaxIndex(cliffFeeNumerator, feeIncrementBps)
    const i = toNumerator(feeIncrementBps, BigInt(FEE_DENOMINATOR))
    const x0 = referenceAmount
    const one = 1n
    const two = 2n

    let tradingFeeNumerator: bigint
    if (a < maxIndex) {
        const numerator1 = c + c * a + (i * a * (a + one)) / two
        const numerator2 = c + i * (a + one)
        tradingFeeNumerator = x0 * numerator1 + b * numerator2
    } else {
        const numerator1 =
            c + c * maxIndex + (i * maxIndex * (maxIndex + one)) / two
        const leftAmount = (a - maxIndex) * x0 + b
        tradingFeeNumerator =
            x0 * numerator1 + leftAmount * BigInt(MAX_FEE_NUMERATOR)
    }

    const denominator = BigInt(FEE_DENOMINATOR)
    const tradingFee = (tradingFeeNumerator + denominator - one) / denominator

    // numerator = trading_fee * FEE_DENOMINATOR / input_amount, rounded up
    return mulDiv(
        tradingFee,
        BigInt(FEE_DENOMINATOR),
        includedFeeAmount,
        Rounding.Up
    )
}
