import { RESOLUTION, U128_MAX } from '../constants'
import { ProgramError } from './errors'

/**
 * The program's safe_math on bigint. bigint is arbitrary precision, so only
 * subtraction and division can fail here; the u64 and u128 bounds are
 * checked by the callers.
 */
export class SafeMath {
    static add(a: bigint, b: bigint): bigint {
        return a + b
    }

    static sub(a: bigint, b: bigint): bigint {
        if (b > a) {
            throw new Error(ProgramError.MathOverflow)
        }
        return a - b
    }

    static mul(a: bigint, b: bigint): bigint {
        return a * b
    }

    static div(a: bigint, b: bigint): bigint {
        if (b === 0n) {
            throw new Error(ProgramError.MathOverflow)
        }
        return a / b
    }

    static shl(a: bigint, b: number): bigint {
        return a << BigInt(b)
    }

    static shr(a: bigint, b: number): bigint {
        return a >> BigInt(b)
    }
}

const MAX_EXPONENTIAL = 0x80000n
const I32_MIN = -2147483648n

function mulQ64(left: bigint, right: bigint): bigint {
    const product = left * right
    if (product > U128_MAX) {
        throw new Error(ProgramError.MathOverflow)
    }
    return product >> BigInt(RESOLUTION)
}

/**
 * Q64 power, matching the program. A base at or above 1 is inverted through
 * u128::MAX so each multiplication stays inside u128.
 */
export function pow(
    base: bigint,
    exponent: bigint,
    scaling: boolean = true
): bigint {
    const one = 1n << BigInt(RESOLUTION)

    if (exponent === I32_MIN || base < 0n || base > U128_MAX) {
        throw new Error(ProgramError.MathOverflow)
    }
    if (exponent === 0n) {
        return one
    }

    let invert = exponent < 0n
    const exp = invert ? -exponent : exponent
    if (exp >= MAX_EXPONENTIAL) {
        throw new Error(ProgramError.MathOverflow)
    }

    let squaredBase = base
    let result = one
    if (squaredBase >= result) {
        squaredBase = U128_MAX / squaredBase
        invert = !invert
    }

    let remaining = exp
    while (remaining !== 0n) {
        if ((remaining & 1n) === 1n) {
            result = mulQ64(result, squaredBase)
        }
        squaredBase = mulQ64(squaredBase, squaredBase)
        remaining >>= 1n
    }

    if (result === 0n) {
        throw new Error(ProgramError.MathOverflow)
    }
    if (invert) {
        result = U128_MAX / result
    }

    return scaling ? result : result >> BigInt(RESOLUTION)
}
