import type { Address, GetProgramAccountsMemcmpFilter } from '@solana/kit'
import { MAX_BASIS_POINT, FEE_DENOMINATOR, NATIVE_MINT } from '../constants'
import Decimal from 'decimal.js'
import type { LockedVestingParameters } from '../types'

/** A UI amount in lamports, rounded down. */
export function convertToLamports(
    amount: number | string | Decimal,
    tokenDecimal: number
): bigint {
    return fromDecimalToBigInt(
        new Decimal(amount).mul(Decimal.pow(10, tokenDecimal))
    )
}

/** A Decimal as a bigint, rounded down. */
export function fromDecimalToBigInt(value: Decimal): bigint {
    return BigInt(value.floor().toFixed())
}

/** A memcmp filter on an address field at a byte offset of the account data. */
export function createProgramAccountFilter(
    address: Address,
    offset: number
): GetProgramAccountsMemcmpFilter[] {
    return [
        {
            memcmp: {
                offset: BigInt(offset),
                bytes: address,
                encoding: 'base58',
            },
        },
    ]
}

export function isNativeSol(mint: Address): boolean {
    return mint === NATIVE_MINT
}

export function isDefaultLockedVesting(
    lockedVesting: LockedVestingParameters
): boolean {
    return (
        lockedVesting.amountPerPeriod === 0n &&
        lockedVesting.cliffDurationFromMigrationTime === 0n &&
        lockedVesting.frequency === 0n &&
        lockedVesting.numberOfPeriod === 0n &&
        lockedVesting.cliffUnlockAmount === 0n
    )
}

/** Basis points in [0, 10_000] as a fee numerator over FEE_DENOMINATOR. */
export function bpsToFeeNumerator(bps: number): bigint {
    if (!Number.isInteger(bps)) {
        throw new Error('bps must be a whole number')
    }
    return (BigInt(bps) * BigInt(FEE_DENOMINATOR)) / BigInt(MAX_BASIS_POINT)
}

/** A fee numerator over FEE_DENOMINATOR as basis points, rounded down. */
export function feeNumeratorToBps(feeNumerator: bigint): number {
    return Number(
        (feeNumerator * BigInt(MAX_BASIS_POINT)) / BigInt(FEE_DENOMINATOR)
    )
}
