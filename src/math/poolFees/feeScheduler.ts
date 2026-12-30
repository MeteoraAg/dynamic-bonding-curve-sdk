import { MAX_BASIS_POINT, ONE_Q64, U16_MAX } from '../../constants'
import { pow, SafeMath } from '../safeMath'
import { BaseFeeMode } from '../../types'
import { ProgramError } from '../errors'

/** The fee after every period has elapsed. */
export function getFeeSchedulerMinBaseFeeNumerator(
    cliffFeeNumerator: bigint,
    numberOfPeriod: number,
    reductionFactor: bigint,
    feeSchedulerMode: BaseFeeMode
): bigint {
    return getBaseFeeNumeratorByPeriod(
        cliffFeeNumerator,
        numberOfPeriod,
        BigInt(numberOfPeriod),
        reductionFactor,
        feeSchedulerMode
    )
}

/** The fee in a period, which stops decaying after numberOfPeriod. */
export function getBaseFeeNumeratorByPeriod(
    cliffFeeNumerator: bigint,
    numberOfPeriod: number,
    period: bigint,
    reductionFactor: bigint,
    feeSchedulerMode: BaseFeeMode
): bigint {
    const periodNumber = Number(
        period < BigInt(numberOfPeriod) ? period : BigInt(numberOfPeriod)
    )
    if (periodNumber > U16_MAX) {
        throw new Error(ProgramError.MathOverflow)
    }

    switch (feeSchedulerMode) {
        case BaseFeeMode.FeeSchedulerLinear:
            return getFeeNumeratorOnLinearFeeScheduler(
                cliffFeeNumerator,
                reductionFactor,
                periodNumber
            )
        case BaseFeeMode.FeeSchedulerExponential:
            return getFeeNumeratorOnExponentialFeeScheduler(
                cliffFeeNumerator,
                reductionFactor,
                periodNumber
            )
        default:
            throw new Error(ProgramError.InvalidBaseFeeMode)
    }
}

/** fee = cliff_fee_numerator - period * reduction_factor */
export function getFeeNumeratorOnLinearFeeScheduler(
    cliffFeeNumerator: bigint,
    reductionFactor: bigint,
    period: number
): bigint {
    return SafeMath.sub(
        cliffFeeNumerator,
        SafeMath.mul(BigInt(period), reductionFactor)
    )
}

/** fee = cliff_fee_numerator * (1 - reduction_factor / 10_000)^period in Q64 */
export function getFeeNumeratorOnExponentialFeeScheduler(
    cliffFeeNumerator: bigint,
    reductionFactor: bigint,
    period: number
): bigint {
    if (period === 0) {
        return cliffFeeNumerator
    }
    const bps = SafeMath.div(
        SafeMath.shl(reductionFactor, 64),
        BigInt(MAX_BASIS_POINT)
    )
    const base = SafeMath.sub(ONE_Q64, bps)
    const result = pow(base, BigInt(period))
    return SafeMath.div(SafeMath.mul(cliffFeeNumerator, result), ONE_Q64)
}

/** The fee at currentPoint, with period = (currentPoint - activationPoint) / periodFrequency. */
export function getBaseFeeNumerator(
    cliffFeeNumerator: bigint,
    numberOfPeriod: number,
    periodFrequency: bigint,
    reductionFactor: bigint,
    feeSchedulerMode: BaseFeeMode,
    currentPoint: bigint,
    activationPoint: bigint
): bigint {
    if (periodFrequency === 0n) {
        return cliffFeeNumerator
    }
    const period = SafeMath.div(
        SafeMath.sub(currentPoint, activationPoint),
        periodFrequency
    )
    return getBaseFeeNumeratorByPeriod(
        cliffFeeNumerator,
        numberOfPeriod,
        period,
        reductionFactor,
        feeSchedulerMode
    )
}
