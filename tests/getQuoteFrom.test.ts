import { expect, test, describe } from 'vitest'
import { generateKeyPairSigner } from '@solana/kit'
import {
    BaseFeeMode,
    BuildCurveParams,
    NATIVE_MINT,
    SwapMode,
    TokenType,
    buildCurve,
    getQuoteFromInputAmount,
    getQuoteFromOutputAmount,
} from '../src'
import { curveBaseParams } from './utils/curve'

const curveParams: BuildCurveParams = {
    ...curveBaseParams(),
    percentageSupplyOnMigration: 20,
    migrationQuoteThreshold: 10,
}

const curveConfig = buildCurve(curveParams)

describe('getQuoteFrom', () => {
    test('quotes exact-in and exact-out from a curve before a pool exists', () => {
        const amountIn = 1_000_000_000n

        const exactIn = getQuoteFromInputAmount({
            config: curveConfig,
            swapBaseForQuote: false,
            swapMode: SwapMode.ExactIn,
            amountIn,
            slippageBps: 50,
        })

        expect(exactIn.outputAmount > 0n).toBe(true)
        expect(
            exactIn.minimumAmountOut! < exactIn.excludedTransferFeeAmountOut
        ).toBe(true)
        expect(exactIn.includedTransferFeeAmountIn).toBe(amountIn)

        const exactOut = getQuoteFromOutputAmount({
            config: curveConfig,
            swapBaseForQuote: false,
            amountOut: exactIn.outputAmount,
            slippageBps: 50,
        })

        expect(exactOut.outputAmount).toBe(exactIn.outputAmount)
        expect(
            exactOut.maximumAmountIn! >= exactOut.includedFeeInputAmount
        ).toBe(true)
    })

    test('quotes createConfig params the same as the curve they contain', async () => {
        const wallet = (await generateKeyPairSigner()).address
        const createConfigParams = {
            ...curveConfig,
            config: (await generateKeyPairSigner()).address,
            feeClaimer: wallet,
            leftoverReceiver: wallet,
            quoteMint: NATIVE_MINT,
            payer: wallet,
        }
        const params = {
            swapBaseForQuote: false,
            amountIn: 1_000_000_000n,
        }

        expect(
            getQuoteFromInputAmount({ ...params, config: createConfigParams })
        ).toEqual(getQuoteFromInputAmount({ ...params, config: curveConfig }))
    })

    test('partial fill returns the unfilled input', () => {
        const amountIn = 100_000_000_000_000_000_000n

        expect(() =>
            getQuoteFromInputAmount({
                config: curveConfig,
                swapBaseForQuote: false,
                swapMode: SwapMode.ExactIn,
                amountIn,
            })
        ).toThrow('Liquidity in bonding curve is insufficient')

        const partial = getQuoteFromInputAmount({
            config: curveConfig,
            swapBaseForQuote: false,
            swapMode: SwapMode.PartialFill,
            amountIn,
        })

        expect(partial.outputAmount > 0n).toBe(true)
        expect(partial.amountLeft > 0n).toBe(true)
        expect(partial.includedFeeInputAmount < amountIn).toBe(true)
    })

    test('first swap with min fee applies before a pool exists', () => {
        const config = buildCurve({
            ...curveParams,
            fee: {
                ...curveParams.fee,
                baseFeeParams: {
                    baseFeeMode: BaseFeeMode.FeeSchedulerLinear,
                    feeSchedulerParam: {
                        startingFeeBps: 5000,
                        endingFeeBps: 100,
                        numberOfPeriod: 100,
                        totalDuration: 600,
                    },
                },
                enableFirstSwapWithMinFee: true,
            },
        })
        const amountIn = 1_000_000_000n

        const cliffFee = getQuoteFromInputAmount({
            config,
            swapBaseForQuote: false,
            swapMode: SwapMode.ExactIn,
            amountIn,
        })
        const minFee = getQuoteFromInputAmount({
            config,
            swapBaseForQuote: false,
            swapMode: SwapMode.ExactIn,
            amountIn,
            eligibleForFirstSwapWithMinFee: true,
        })

        expect(minFee.tradingFee < cliffFee.tradingFee).toBe(true)
        expect(minFee.outputAmount > cliffFee.outputAmount).toBe(true)
    })

    test('a Token-2022 quote mint requires quoteMint and currentEpoch', () => {
        expect(() =>
            getQuoteFromInputAmount({
                config: curveConfig,
                quoteTokenFlag: TokenType.Token2022,
                swapBaseForQuote: false,
                swapMode: SwapMode.ExactIn,
                amountIn: 1_000_000_000n,
            })
        ).toThrow('quoteMint and currentEpoch are required')
    })

    test('a fee scheduler stays at the cliff fee when currentPoint is set', () => {
        const schedulerConfig = buildCurve({
            ...curveParams,
            fee: {
                ...curveParams.fee,
                baseFeeParams: {
                    baseFeeMode: BaseFeeMode.FeeSchedulerLinear,
                    feeSchedulerParam: {
                        startingFeeBps: 500,
                        endingFeeBps: 100,
                        numberOfPeriod: 10,
                        totalDuration: 1000,
                    },
                },
            },
        })
        const amountIn = 1_000_000_000n
        const atZero = getQuoteFromInputAmount({
            config: schedulerConfig,
            swapBaseForQuote: false,
            amountIn,
        })
        const atLaterPoint = getQuoteFromInputAmount({
            config: schedulerConfig,
            swapBaseForQuote: false,
            amountIn,
            currentPoint: 500n,
        })

        expect(atLaterPoint.tradingFee).toBe(atZero.tradingFee)
        expect(atLaterPoint.outputAmount).toBe(atZero.outputAmount)
    })
})
