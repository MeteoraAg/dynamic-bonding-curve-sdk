import { FEE_DENOMINATOR, U64_MAX } from '../constants'
import { Rounding } from '../types'
import { mulDiv } from './utilsMath'
import { SafeMath } from './safeMath'
import { ProgramError } from './errors'

/**
 * [amount after the fee, fee], with the fee rounded up;
 * the program's PoolFeesConfig::get_excluded_fee_amount.
 */
export function getExcludedFeeAmount(
    tradeFeeNumerator: bigint,
    includedFeeAmount: bigint
): [bigint, bigint] {
    const tradingFee = mulDiv(
        includedFeeAmount,
        tradeFeeNumerator,
        BigInt(FEE_DENOMINATOR),
        Rounding.Up
    )
    return [SafeMath.sub(includedFeeAmount, tradingFee), tradingFee]
}

/**
 * [amount before the fee, fee], rounded up and bounded by u64;
 * the program's PoolFeesConfig::get_included_fee_amount.
 */
export function getIncludedFeeAmount(
    tradeFeeNumerator: bigint,
    excludedFeeAmount: bigint
): [bigint, bigint] {
    const includedFeeAmount = mulDiv(
        excludedFeeAmount,
        BigInt(FEE_DENOMINATOR),
        SafeMath.sub(BigInt(FEE_DENOMINATOR), tradeFeeNumerator),
        Rounding.Up
    )
    if (includedFeeAmount > U64_MAX) {
        throw new Error(ProgramError.TypeCastFailed)
    }
    return [
        includedFeeAmount,
        SafeMath.sub(includedFeeAmount, excludedFeeAmount),
    ]
}
