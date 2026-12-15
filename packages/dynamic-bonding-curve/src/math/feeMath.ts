import { SafeMath } from './safeMath'
import { mulDiv } from './utilsMath'
import {
    HOST_FEE_PERCENT,
    MAX_FEE_NUMERATOR,
    PROTOCOL_FEE_PERCENT,
} from '../constants'
import {
    CollectFeeMode,
    Rounding,
    TradeDirection,
    type FeeMode,
    type FeeOnAmountResult,
    type QuoteDynamicFee,
    type QuotePoolFees,
    type QuoteVolatilityTracker,
} from '../types'
import { getBaseFeeHandler } from './poolFees/baseFee'
import { getVariableFeeNumerator } from './poolFees/dynamicFee'
import { ProgramError } from './errors'
import { getExcludedFeeAmount } from './feeAmount'

export { getExcludedFeeAmount, getIncludedFeeAmount } from './feeAmount'

// (collect fee mode, trade direction) -> [fees on input, fees on base token]
const FEE_MODES: Partial<
    Record<CollectFeeMode, Partial<Record<TradeDirection, [boolean, boolean]>>>
> = {
    [CollectFeeMode.QuoteToken]: {
        [TradeDirection.BaseToQuote]: [false, false],
        [TradeDirection.QuoteToBase]: [true, false],
    },
    [CollectFeeMode.OutputToken]: {
        [TradeDirection.BaseToQuote]: [false, false],
        [TradeDirection.QuoteToBase]: [false, true],
    },
}

/** Which side of a swap the fee is taken from; the program's FeeMode::get_fee_mode. */
export function getFeeMode(
    collectFeeMode: CollectFeeMode,
    tradeDirection: TradeDirection,
    hasReferral: boolean
): FeeMode {
    const mode = FEE_MODES[collectFeeMode]?.[tradeDirection]
    if (!mode) {
        throw new Error(ProgramError.InvalidCollectFeeMode)
    }
    const [feesOnInput, feesOnBaseToken] = mode
    return { feesOnInput, feesOnBaseToken, hasReferral }
}

function baseFeeHandlerOf(poolFees: QuotePoolFees) {
    const { baseFee } = poolFees
    return getBaseFeeHandler(
        baseFee.cliffFeeNumerator,
        baseFee.firstFactor,
        baseFee.secondFactor,
        baseFee.thirdFactor,
        baseFee.baseFeeMode
    )
}

/** The program's PoolFeesConfig::get_min_base_fee_numerator. */
export function getMinBaseFeeNumerator(poolFees: QuotePoolFees): bigint {
    return baseFeeHandlerOf(poolFees).getMinBaseFeeNumerator()
}

/** Base plus dynamic fee numerator for an amount that includes the fee. */
export function getTotalFeeNumeratorFromIncludedFeeAmount(
    poolFees: QuotePoolFees,
    volatilityTracker: QuoteVolatilityTracker,
    currentPoint: bigint,
    activationPoint: bigint,
    includedFeeAmount: bigint,
    tradeDirection: TradeDirection
): bigint {
    const baseFeeNumerator = baseFeeHandlerOf(
        poolFees
    ).getBaseFeeNumeratorFromIncludedFeeAmount(
        currentPoint,
        activationPoint,
        tradeDirection,
        includedFeeAmount
    )
    return getTotalFeeNumerator(
        baseFeeNumerator,
        poolFees.dynamicFee,
        volatilityTracker
    )
}

/** Base plus dynamic fee numerator for an amount that excludes the fee. */
export function getTotalFeeNumeratorFromExcludedFeeAmount(
    poolFees: QuotePoolFees,
    volatilityTracker: QuoteVolatilityTracker,
    currentPoint: bigint,
    activationPoint: bigint,
    excludedFeeAmount: bigint,
    tradeDirection: TradeDirection
): bigint {
    const baseFeeNumerator = baseFeeHandlerOf(
        poolFees
    ).getBaseFeeNumeratorFromExcludedFeeAmount(
        currentPoint,
        activationPoint,
        tradeDirection,
        excludedFeeAmount
    )
    return getTotalFeeNumerator(
        baseFeeNumerator,
        poolFees.dynamicFee,
        volatilityTracker
    )
}

/** Base plus dynamic fee numerator, capped at MAX_FEE_NUMERATOR. */
export function getTotalFeeNumerator(
    baseFeeNumerator: bigint,
    dynamicFee: QuoteDynamicFee,
    volatilityTracker: QuoteVolatilityTracker
): bigint {
    const total = SafeMath.add(
        getVariableFeeNumerator(dynamicFee, volatilityTracker),
        baseFeeNumerator
    )
    const maxFeeNumerator = BigInt(MAX_FEE_NUMERATOR)
    return total < maxFeeNumerator ? total : maxFeeNumerator
}

/** Take the fee out of an amount and split it; the program's get_fee_on_amount. */
export function getFeeOnAmount(
    tradeFeeNumerator: bigint,
    amount: bigint,
    hasReferral: boolean
): FeeOnAmountResult {
    const [amountAfterFee, feeAmount] = getExcludedFeeAmount(
        tradeFeeNumerator,
        amount
    )
    const [tradingFee, protocolFee, referralFee] = splitFees(
        feeAmount,
        hasReferral
    )
    return { amount: amountAfterFee, tradingFee, protocolFee, referralFee }
}

/**
 * [trading fee, protocol fee, referral fee]: the protocol takes
 * PROTOCOL_FEE_PERCENT of the fee and the referrer HOST_FEE_PERCENT of that,
 * both rounded down.
 */
export function splitFees(
    feeAmount: bigint,
    hasReferral: boolean
): [bigint, bigint, bigint] {
    const protocolFee = mulDiv(
        feeAmount,
        BigInt(PROTOCOL_FEE_PERCENT),
        100n,
        Rounding.Down
    )
    const tradingFee = SafeMath.sub(feeAmount, protocolFee)
    const referralFee = hasReferral
        ? mulDiv(protocolFee, BigInt(HOST_FEE_PERCENT), 100n, Rounding.Down)
        : 0n
    return [tradingFee, SafeMath.sub(protocolFee, referralFee), referralFee]
}
