import { SafeMath } from './safeMath'
import { mulDiv } from './utilsMath'
import { RESOLUTION } from '../constants'
import { Rounding } from '../types'
import { requireU128, requireU64 } from './bounds'
import { ProgramError } from './errors'

/** L = Δb / (√P_upper - √P_lower), rounded down, bounded by u128. */
export function getInitialLiquidityFromDeltaQuote(
    quoteAmount: bigint,
    sqrtMinPrice: bigint,
    sqrtPrice: bigint
): bigint {
    const priceDelta = SafeMath.sub(sqrtPrice, sqrtMinPrice)
    return requireU128(SafeMath.div(SafeMath.shl(quoteAmount, 128), priceDelta))
}

/** L = Δa * √P_lower * √P_upper / (√P_upper - √P_lower), rounded down. */
export function getInitialLiquidityFromDeltaBase(
    baseAmount: bigint,
    sqrtMaxPrice: bigint,
    sqrtPrice: bigint
): bigint {
    const priceDelta = SafeMath.sub(sqrtMaxPrice, sqrtPrice)
    const prod = SafeMath.mul(SafeMath.mul(baseAmount, sqrtPrice), sqrtMaxPrice)
    return SafeMath.div(prod, priceDelta)
}

/** Δa = L * (√P_upper - √P_lower) / (√P_upper * √P_lower), bounded by u64. */
export function getDeltaAmountBaseUnsigned(
    lowerSqrtPrice: bigint,
    upperSqrtPrice: bigint,
    liquidity: bigint,
    round: Rounding
): bigint {
    return requireU64(
        getDeltaAmountBaseUnsigned256(
            lowerSqrtPrice,
            upperSqrtPrice,
            liquidity,
            round
        )
    )
}

/** Δa = L * (√P_upper - √P_lower) / (√P_upper * √P_lower), unbounded. */
export function getDeltaAmountBaseUnsigned256(
    lowerSqrtPrice: bigint,
    upperSqrtPrice: bigint,
    liquidity: bigint,
    round: Rounding
): bigint {
    const numerator = SafeMath.sub(upperSqrtPrice, lowerSqrtPrice)
    const denominator = SafeMath.mul(lowerSqrtPrice, upperSqrtPrice)
    return mulDiv(liquidity, numerator, denominator, round)
}

/** Δb = L * (√P_upper - √P_lower), bounded by u64. */
export function getDeltaAmountQuoteUnsigned(
    lowerSqrtPrice: bigint,
    upperSqrtPrice: bigint,
    liquidity: bigint,
    round: Rounding
): bigint {
    return requireU64(
        getDeltaAmountQuoteUnsigned256(
            lowerSqrtPrice,
            upperSqrtPrice,
            liquidity,
            round
        )
    )
}

/** Δb = L * (√P_upper - √P_lower), unbounded. */
export function getDeltaAmountQuoteUnsigned256(
    lowerSqrtPrice: bigint,
    upperSqrtPrice: bigint,
    liquidity: bigint,
    round: Rounding
): bigint {
    const prod = SafeMath.mul(
        liquidity,
        SafeMath.sub(upperSqrtPrice, lowerSqrtPrice)
    )
    if (round === Rounding.Up) {
        const denominator = 1n << BigInt(RESOLUTION * 2)
        return SafeMath.div(SafeMath.add(prod, denominator - 1n), denominator)
    }
    return SafeMath.shr(prod, RESOLUTION * 2)
}

function requireSwapInputs(
    sqrtPrice: bigint,
    liquidity: bigint,
    amount: bigint
): void {
    requireU128(sqrtPrice)
    requireU128(liquidity)
    requireU64(amount)
    if (sqrtPrice === 0n) {
        throw new Error('sqrt_price must be greater than 0')
    }
    if (liquidity === 0n) {
        throw new Error('liquidity must be greater than 0')
    }
}

/** Next sqrt price after amountIn of base (baseForQuote) or quote enters the segment. */
export function getNextSqrtPriceFromInput(
    sqrtPrice: bigint,
    liquidity: bigint,
    amountIn: bigint,
    baseForQuote: boolean
): bigint {
    requireSwapInputs(sqrtPrice, liquidity, amountIn)
    // round so the target price is not passed
    return baseForQuote
        ? getNextSqrtPriceFromBaseAmountInRoundingUp(
              sqrtPrice,
              liquidity,
              amountIn
          )
        : getNextSqrtPriceFromQuoteAmountInRoundingDown(
              sqrtPrice,
              liquidity,
              amountIn
          )
}

/** Next sqrt price after amountOut of quote (baseForQuote) or base leaves the segment. */
export function getNextSqrtPriceFromOutput(
    sqrtPrice: bigint,
    liquidity: bigint,
    amountOut: bigint,
    baseForQuote: boolean
): bigint {
    requireSwapInputs(sqrtPrice, liquidity, amountOut)
    return baseForQuote
        ? getNextSqrtPriceFromQuoteAmountOutRoundingDown(
              sqrtPrice,
              liquidity,
              amountOut
          )
        : getNextSqrtPriceFromBaseAmountOutRoundingUp(
              sqrtPrice,
              liquidity,
              amountOut
          )
}

/** √P' = √P - ceil(Δy / L) */
export function getNextSqrtPriceFromQuoteAmountOutRoundingDown(
    sqrtPrice: bigint,
    liquidity: bigint,
    amount: bigint
): bigint {
    const qAmount = SafeMath.shl(amount, 128)
    const quotient = SafeMath.div(
        SafeMath.add(qAmount, SafeMath.sub(liquidity, 1n)),
        liquidity
    )
    return requireU128(SafeMath.sub(sqrtPrice, quotient))
}

/** √P' = √P * L / (L - Δx * √P), rounded up */
export function getNextSqrtPriceFromBaseAmountOutRoundingUp(
    sqrtPrice: bigint,
    liquidity: bigint,
    amount: bigint
): bigint {
    if (amount === 0n) {
        return sqrtPrice
    }
    const denominator = SafeMath.sub(liquidity, SafeMath.mul(amount, sqrtPrice))
    if (denominator === 0n) {
        throw new Error(ProgramError.TypeCastFailed)
    }
    return requireU128(mulDiv(liquidity, sqrtPrice, denominator, Rounding.Up))
}

/**
 * √P' = √P * L / (L + Δx * √P), rounded up so an exact output is met and an
 * exact input does not move the price further than necessary.
 */
export function getNextSqrtPriceFromBaseAmountInRoundingUp(
    sqrtPrice: bigint,
    liquidity: bigint,
    amount: bigint
): bigint {
    if (amount === 0n) {
        return sqrtPrice
    }
    const denominator = SafeMath.add(liquidity, SafeMath.mul(amount, sqrtPrice))
    return requireU128(mulDiv(liquidity, sqrtPrice, denominator, Rounding.Up))
}

/**
 * √P' = √P + Δy / L, rounded down so an exact output is met and an exact
 * input does not move the price further than necessary.
 */
export function getNextSqrtPriceFromQuoteAmountInRoundingDown(
    sqrtPrice: bigint,
    liquidity: bigint,
    amount: bigint
): bigint {
    const quotient = SafeMath.div(
        SafeMath.shl(amount, RESOLUTION * 2),
        liquidity
    )
    return requireU128(SafeMath.add(sqrtPrice, quotient))
}

/**
 * The points of a stored curve up to the first zero point. PoolConfig.curve
 * holds the program's MAX_CURVE_POINT_CONFIG (20) entries and the unused ones
 * are zero; the program stops at the first of them.
 */
export function liveCurve<T extends { sqrtPrice: bigint; liquidity: bigint }>(
    curve: T[]
): T[] {
    const end = curve.findIndex(
        (point) => point.sqrtPrice === 0n || point.liquidity === 0n
    )
    return end === -1 ? curve : curve.slice(0, end)
}
