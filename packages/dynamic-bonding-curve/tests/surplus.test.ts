import { describe, expect, test } from 'vitest'
import { getSurplusBreakdown } from '../src'

describe('getSurplusBreakdown', () => {
    test('is zero until the quote reserve reaches the threshold', () => {
        const split = getSurplusBreakdown(999n, 1000n, 30)
        expect(split.total).toBe(0n)
        expect(split.partner).toBe(0n)
        expect(split.creator).toBe(0n)
        expect(split.protocol).toBe(0n)
    })

    test('splits 80% between partner and creator and leaves the rest to the protocol', () => {
        const split = getSurplusBreakdown(1123n, 1000n, 30)
        expect(split.total).toBe(123n)
        // floor(123 * 80 / 100) = 98, floor(98 * 30 / 100) = 29
        expect(split.creator).toBe(29n)
        expect(split.partner).toBe(69n)
        expect(split.protocol).toBe(25n)
    })

    test('a zero creator percentage gives the partner the whole share', () => {
        const split = getSurplusBreakdown(2000n, 1000n, 0)
        expect(split.creator).toBe(0n)
        expect(split.partner).toBe(800n)
        expect(split.protocol).toBe(200n)
    })
})
