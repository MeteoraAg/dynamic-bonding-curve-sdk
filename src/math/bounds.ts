import { U128_MAX, U64_MAX } from '../constants'
import { ProgramError } from './errors'

export function requireU64(value: bigint): bigint {
    if (value > U64_MAX) {
        throw new Error(ProgramError.MathOverflow)
    }
    return value
}

export function requireU128(value: bigint): bigint {
    if (value > U128_MAX) {
        throw new Error(ProgramError.TypeCastFailed)
    }
    return value
}
