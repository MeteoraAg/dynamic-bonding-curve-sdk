import { Rounding } from '../types'
import { MAX_BASIS_POINT } from '../constants'
import { ProgramError } from './errors'

/** (x * y) / denominator with the given rounding; the program's mul_div. */
export function mulDiv(
    x: bigint,
    y: bigint,
    denominator: bigint,
    rounding: Rounding
): bigint {
    if (denominator === 0n) {
        throw new Error(ProgramError.MathOverflow)
    }
    const prod = x * y
    if (rounding === Rounding.Up) {
        return (prod + (denominator - 1n)) / denominator
    }
    return prod / denominator
}

/** bps * feeDenominator / 10_000, rounded down; the program's to_numerator. */
export function toNumerator(bps: bigint, feeDenominator: bigint): bigint {
    return mulDiv(bps, feeDenominator, BigInt(MAX_BASIS_POINT), Rounding.Down)
}

/** Integer square root by Newton's method, rounded down; the program's sqrt_u256. */
export function sqrt(value: bigint): bigint {
    if (value <= 1n) {
        return value
    }
    let x = value
    let y = (value + 1n) / 2n
    while (y < x) {
        x = y
        y = (x + value / x) / 2n
    }
    return x
}
