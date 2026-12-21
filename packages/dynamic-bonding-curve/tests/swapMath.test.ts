import { describe, expect, test } from 'vitest'
import { CollectFeeMode, TradeDirection } from '../src'
import {
    calculateBaseToQuoteFromAmountIn,
    getFeeMode,
    getIncludedFeeAmount,
} from '../src/math'
import { buildTestCurveConfig } from './utils/common'
import { MAX_FEE_NUMERATOR, U64_MAX } from '../src/constants'

describe('calculateBaseToQuoteFromAmountIn', () => {
    const curveConfig = buildTestCurveConfig()

    test('calculateBaseToQuoteFromAmountIn returns amountLeft when input exceeds available liquidity', () => {
        const configState = {
            curve: curveConfig.curve,
            sqrtStartPrice: curveConfig.sqrtStartPrice,
        }

        const currentSqrtPrice = curveConfig.sqrtStartPrice

        const excessiveAmountIn = 1_000_000_000_000_000n

        const result = calculateBaseToQuoteFromAmountIn(
            configState,
            currentSqrtPrice,
            excessiveAmountIn
        )

        expect(result.nextSqrtPrice).toBe(curveConfig.sqrtStartPrice)

        expect(result.amountLeft >= 0n).toBe(true)
        expect(result.amountLeft).toBe(excessiveAmountIn)

        expect(result.outputAmount).toBe(0n)
    })

    test('calculateBaseToQuoteFromAmountIn caps at sqrtStartPrice when selling pushes price below', () => {
        const configState = {
            curve: curveConfig.curve,
            sqrtStartPrice: curveConfig.sqrtStartPrice,
        }

        let currentSqrtPrice = curveConfig.sqrtStartPrice
        for (const point of curveConfig.curve) {
            if (point.sqrtPrice !== 0n && point.sqrtPrice > currentSqrtPrice) {
                currentSqrtPrice = point.sqrtPrice
            }
        }

        const excessiveAmountIn = 10_000_000_000_000_000_000n

        const result = calculateBaseToQuoteFromAmountIn(
            configState,
            currentSqrtPrice,
            excessiveAmountIn
        )

        expect(result.nextSqrtPrice).toBe(curveConfig.sqrtStartPrice)

        expect(result.amountLeft > 0n).toBe(true)
        expect(result.outputAmount > 0n).toBe(true)
    })
})

describe('swap fee math bounds', () => {
    test('getFeeMode rejects an unknown collect fee mode', () => {
        expect(() =>
            getFeeMode(2 as CollectFeeMode, TradeDirection.QuoteToBase, false)
        ).toThrow('Invalid collect fee mode')
    })

    test('getIncludedFeeAmount rejects an amount above u64', () => {
        expect(() =>
            getIncludedFeeAmount(BigInt(MAX_FEE_NUMERATOR), U64_MAX)
        ).toThrow('Type cast error')
    })
})
