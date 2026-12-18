import {
    ActivationType,
    getRateLimiterParams,
    getBaseFeeParams,
    BaseFeeMode,
    bpsToFeeNumerator,
} from '../src'
import { getFeeNumeratorFromIncludedAmount } from '../src/math'
import { expect, test, describe } from 'vitest'

describe('Rate Limiter tests', () => {
    test('getRateLimiterParams', () => {
        const baseFeeBps = 100 // 1%
        const feeIncrementBps = 10 // 10 bps
        const referenceAmount = 0.2
        const maxLimiterDuration = 100000 // slots
        const tokenQuoteDecimal = 6
        const activationType = ActivationType.Slot

        const params = getRateLimiterParams(
            baseFeeBps,
            feeIncrementBps,
            referenceAmount,
            maxLimiterDuration,
            tokenQuoteDecimal,
            activationType
        )

        expect(params.baseFeeMode).toBe(BaseFeeMode.RateLimiter)
        expect(params.cliffFeeNumerator).toBe(bpsToFeeNumerator(baseFeeBps))
        expect(params.firstFactor).toBeGreaterThan(0) // feeIncrementBps
        expect(params.secondFactor).toBe(BigInt(maxLimiterDuration))
        expect(params.thirdFactor).toBe(
            BigInt(referenceAmount * 10 ** tokenQuoteDecimal)
        )

        const fee = getFeeNumeratorFromIncludedAmount(
            params.cliffFeeNumerator,
            BigInt(referenceAmount * 1e9),
            BigInt(feeIncrementBps),
            BigInt(0.4 * 1e9)
        )

        const fee2 = getFeeNumeratorFromIncludedAmount(
            params.cliffFeeNumerator,
            BigInt(referenceAmount * 1e9),
            BigInt(feeIncrementBps),
            BigInt(0.2 * 1e9)
        )

        const fee3 = getFeeNumeratorFromIncludedAmount(
            params.cliffFeeNumerator,
            BigInt(referenceAmount * 1e9),
            BigInt(feeIncrementBps),
            BigInt(0.1 * 1e9)
        )

        const fee4 = getFeeNumeratorFromIncludedAmount(
            params.cliffFeeNumerator,
            BigInt(referenceAmount * 1e9),
            BigInt(feeIncrementBps),
            BigInt(1 * 1e9)
        )

        expect(fee > fee2).toBe(true)
        expect(fee2).toBe(fee3)
        expect(fee4 > fee).toBe(true)
    })

    test('getBaseFeeParams rejects RateLimiter for new configs', () => {
        expect(() =>
            getBaseFeeParams({
                baseFeeMode: BaseFeeMode.RateLimiter,
                rateLimiterParam: {
                    baseFeeBps: 100,
                    feeIncrementBps: 10,
                    referenceAmount: 0.2,
                    maxLimiterDuration: 100000,
                },
            })
        ).toThrow(/RateLimiter is deprecated/)
    })
})
