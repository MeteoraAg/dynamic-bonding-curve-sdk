import { TradeDirection, BaseFeeMode, type BaseFeeHandler } from '../../types'
import {
    getFeeNumeratorFromIncludedAmount,
    getFeeNumeratorFromExcludedAmount,
    isRateLimiterApplied,
} from './rateLimiter'
import {
    getBaseFeeNumerator,
    getFeeSchedulerMinBaseFeeNumerator,
} from './feeScheduler'
import { ProgramError } from '../errors'

export class FeeRateLimiter implements BaseFeeHandler {
    constructor(
        public cliffFeeNumerator: bigint,
        public feeIncrementBps: number,
        public maxLimiterDuration: bigint,
        public referenceAmount: bigint
    ) {}

    getMinBaseFeeNumerator(): bigint {
        return this.cliffFeeNumerator
    }

    private isApplied(
        currentPoint: bigint,
        activationPoint: bigint,
        tradeDirection: TradeDirection
    ): boolean {
        return isRateLimiterApplied(
            currentPoint,
            activationPoint,
            tradeDirection,
            this.maxLimiterDuration,
            this.referenceAmount,
            BigInt(this.feeIncrementBps)
        )
    }

    getBaseFeeNumeratorFromIncludedFeeAmount(
        currentPoint: bigint,
        activationPoint: bigint,
        tradeDirection: TradeDirection,
        includedFeeAmount: bigint
    ): bigint {
        if (!this.isApplied(currentPoint, activationPoint, tradeDirection)) {
            return this.cliffFeeNumerator
        }
        return getFeeNumeratorFromIncludedAmount(
            this.cliffFeeNumerator,
            this.referenceAmount,
            BigInt(this.feeIncrementBps),
            includedFeeAmount
        )
    }

    getBaseFeeNumeratorFromExcludedFeeAmount(
        currentPoint: bigint,
        activationPoint: bigint,
        tradeDirection: TradeDirection,
        excludedFeeAmount: bigint
    ): bigint {
        if (!this.isApplied(currentPoint, activationPoint, tradeDirection)) {
            return this.cliffFeeNumerator
        }
        return getFeeNumeratorFromExcludedAmount(
            this.cliffFeeNumerator,
            this.referenceAmount,
            BigInt(this.feeIncrementBps),
            excludedFeeAmount
        )
    }
}

export class FeeScheduler implements BaseFeeHandler {
    constructor(
        public cliffFeeNumerator: bigint,
        public numberOfPeriod: number,
        public periodFrequency: bigint,
        public reductionFactor: bigint,
        public feeSchedulerMode: BaseFeeMode
    ) {}

    getMinBaseFeeNumerator(): bigint {
        return getFeeSchedulerMinBaseFeeNumerator(
            this.cliffFeeNumerator,
            this.numberOfPeriod,
            this.reductionFactor,
            this.feeSchedulerMode
        )
    }

    // a scheduler's fee depends on the point, not on the amount
    getBaseFeeNumeratorFromIncludedFeeAmount(
        currentPoint: bigint,
        activationPoint: bigint
    ): bigint {
        return getBaseFeeNumerator(
            this.cliffFeeNumerator,
            this.numberOfPeriod,
            this.periodFrequency,
            this.reductionFactor,
            this.feeSchedulerMode,
            currentPoint,
            activationPoint
        )
    }

    getBaseFeeNumeratorFromExcludedFeeAmount(
        currentPoint: bigint,
        activationPoint: bigint
    ): bigint {
        return this.getBaseFeeNumeratorFromIncludedFeeAmount(
            currentPoint,
            activationPoint
        )
    }
}

/**
 * The handler for a base fee config. The factors are the scheduler's
 * numberOfPeriod, periodFrequency and reductionFactor, or the rate limiter's
 * feeIncrementBps, maxLimiterDuration and referenceAmount.
 */
export function getBaseFeeHandler(
    cliffFeeNumerator: bigint,
    firstFactor: number,
    secondFactor: bigint,
    thirdFactor: bigint,
    baseFeeMode: BaseFeeMode
): BaseFeeHandler {
    switch (baseFeeMode) {
        case BaseFeeMode.FeeSchedulerLinear:
        case BaseFeeMode.FeeSchedulerExponential:
            return new FeeScheduler(
                cliffFeeNumerator,
                firstFactor,
                secondFactor,
                thirdFactor,
                baseFeeMode
            )
        case BaseFeeMode.RateLimiter:
            return new FeeRateLimiter(
                cliffFeeNumerator,
                firstFactor,
                secondFactor,
                thirdFactor
            )
        default:
            throw new Error(ProgramError.InvalidBaseFeeMode)
    }
}
