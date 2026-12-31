import { getBaseTokenForSwap } from './price'
import { getTotalVestingAmount } from './vesting'

import {
    MigratedCollectFeeMode,
    MigrationOption,
    Rounding,
    type LiquidityDistributionParameters,
    type LockedVestingParameters,
} from '../types'
import {
    MAX_BASIS_POINT,
    DAMM_V2_COMPOUNDING_DEAD_LIQUIDITY,
    MAX_SQRT_PRICE,
    MIN_SQRT_PRICE,
    PROTOCOL_LIQUIDITY_MIGRATION_FEE_BPS,
    U64_MAX,
    SWAP_BUFFER_PERCENTAGE,
    PARTNER_AND_CREATOR_SURPLUS_SHARE,
} from '../constants'
import Decimal from 'decimal.js'
import {
    getDeltaAmountBaseUnsigned,
    getDeltaAmountQuoteUnsigned,
    getDeltaAmountQuoteUnsigned256,
    getInitialLiquidityFromDeltaBase,
    getInitialLiquidityFromDeltaQuote,
    getNextSqrtPriceFromInput,
    liveCurve,
} from '../math/curve'
import { mulDiv, sqrt } from '../math/utilsMath'
import { fromDecimalToBigInt } from './utils'
import {
    calculateTransferFeeExcludedAmount,
    type EpochTransferFee,
} from '../math/transferFee'
import { ProgramError } from '../math/errors'

/** The base supply a config needs: swap base, migration base and locked vesting (u64). */
export function getTotalTokenSupply(
    swapBaseAmount: bigint,
    migrationBaseThreshold: bigint,
    lockedVestingParams: LockedVestingParameters
): bigint {
    const totalAmount =
        swapBaseAmount +
        migrationBaseThreshold +
        getTotalVestingAmount(lockedVestingParams)
    if (totalAmount > U64_MAX) {
        throw new Error(ProgramError.MathOverflow)
    }
    return totalAmount
}

/**
 * Unrounded quote amount deposited after the migration fee, for sizing a curve.
 * getMigrationQuoteAmountFromThreshold is the program's rounded-up integer form.
 */
export const getMigrationQuoteAmountFromMigrationQuoteThreshold = (
    migrationQuoteThreshold: Decimal,
    migrationFeePercent: number
): Decimal =>
    migrationQuoteThreshold
        .mul(new Decimal(100).sub(new Decimal(migrationFeePercent)))
        .div(new Decimal(100))

/** Unrounded migration quote threshold that deposits migrationQuoteAmount after the fee. */
export const getMigrationQuoteThresholdFromMigrationQuoteAmount = (
    migrationQuoteAmount: Decimal,
    migrationFeePercent: Decimal
): Decimal =>
    migrationQuoteAmount
        .mul(new Decimal(100))
        .div(new Decimal(100).sub(new Decimal(migrationFeePercent)))

/** The protocol migration fee as `[baseFeeAmount, quoteFeeAmount]`. */
export function getProtocolMigrationFee(
    depositBaseAmount: bigint,
    depositQuoteAmount: bigint,
    migrationSqrtPrice: bigint,
    migrationFeeBps: number,
    migrationOption: MigrationOption,
    migratedCollectFeeMode: MigratedCollectFeeMode = MigratedCollectFeeMode.QuoteToken
): [bigint, bigint] {
    const quoteFeeAmount = mulDiv(
        depositQuoteAmount,
        BigInt(migrationFeeBps),
        BigInt(MAX_BASIS_POINT),
        Rounding.Down
    )

    if (
        migrationOption === MigrationOption.MET_DAMM ||
        migratedCollectFeeMode === MigratedCollectFeeMode.Compounding
    ) {
        // DAMM v1 and compounding DAMM v2 migration: fee as same ratio for base
        const baseFeeAmount = mulDiv(
            depositBaseAmount,
            BigInt(migrationFeeBps),
            BigInt(MAX_BASIS_POINT),
            Rounding.Down
        )
        return [baseFeeAmount, quoteFeeAmount]
    } else if (migrationOption === MigrationOption.MET_DAMM_V2) {
        const feeLiquidity = getInitialLiquidityFromDeltaQuote(
            quoteFeeAmount,
            MIN_SQRT_PRICE,
            migrationSqrtPrice
        )
        const baseFeeAmount = getDeltaAmountBaseUnsigned(
            migrationSqrtPrice,
            MAX_SQRT_PRICE,
            feeLiquidity,
            Rounding.Down
        )
        return [baseFeeAmount, quoteFeeAmount]
    } else {
        throw new Error(ProgramError.InvalidMigrationOption)
    }
}

/** The constant product base amount for a quote amount at a sqrt price, rounded up. */
export function constantProductBaseFromQuote(
    migrationQuoteAmount: bigint,
    sqrtMigrationPrice: bigint
): bigint {
    if (sqrtMigrationPrice === 0n) {
        throw new Error(ProgramError.MathOverflow)
    }
    const price = sqrtMigrationPrice * sqrtMigrationPrice
    const quote = migrationQuoteAmount << 128n
    const div = quote / price
    const base = quote % price === 0n ? div : div + 1n
    if (base > U64_MAX) {
        throw new Error(ProgramError.MathOverflow)
    }
    return base
}

/** The base token deposited on migration. DAMM v1 and compounding pools use constant product. */
export const getMigrationBaseToken = (
    migrationQuoteAmount: bigint,
    sqrtMigrationPrice: bigint,
    migrationOption: MigrationOption,
    migratedCollectFeeMode: MigratedCollectFeeMode = MigratedCollectFeeMode.QuoteToken
): bigint => {
    if (
        migrationOption === MigrationOption.MET_DAMM ||
        migratedCollectFeeMode === MigratedCollectFeeMode.Compounding
    ) {
        return constantProductBaseFromQuote(
            migrationQuoteAmount,
            sqrtMigrationPrice
        )
    } else if (migrationOption === MigrationOption.MET_DAMM_V2) {
        const liquidity = getInitialLiquidityFromDeltaQuote(
            migrationQuoteAmount,
            MIN_SQRT_PRICE,
            sqrtMigrationPrice
        )
        return getDeltaAmountBaseUnsigned(
            sqrtMigrationPrice,
            MAX_SQRT_PRICE,
            liquidity,
            Rounding.Up
        )
    } else {
        throw new Error(ProgramError.InvalidMigrationOption)
    }
}

/**
 * Get the quote amount a migration threshold deposits into the migrated pool
 * @param migrationQuoteThreshold - The migration quote threshold in lamports
 * @returns The migration quote amount in lamports, rounded up
 */
export function getMigrationQuoteAmountFromThreshold(
    migrationQuoteThreshold: bigint,
    migrationFeePercentage: number
): bigint {
    return mulDiv(
        migrationQuoteThreshold,
        BigInt(100 - migrationFeePercentage),
        100n,
        Rounding.Up
    )
}

/**
 * Get the quote amount that sizes a migration base amount at a sqrt price
 * @param sqrtMigrationPrice - The migration sqrt price
 * @param migratedCollectFeeMode - Migrated DAMM v2 collect fee mode. Compounding uses constant product.
 * @returns The migration quote amount, rounded down
 */
export function getMigrationQuoteAmountFromMigrationBase(
    migrationBaseAmount: bigint,
    sqrtMigrationPrice: bigint,
    migrationOption: MigrationOption,
    migratedCollectFeeMode: MigratedCollectFeeMode = MigratedCollectFeeMode.QuoteToken
): bigint {
    if (
        migrationOption === MigrationOption.MET_DAMM ||
        migratedCollectFeeMode === MigratedCollectFeeMode.Compounding
    ) {
        return (
            (migrationBaseAmount * sqrtMigrationPrice * sqrtMigrationPrice) >>
            128n
        )
    } else if (migrationOption === MigrationOption.MET_DAMM_V2) {
        const liquidity = getInitialLiquidityFromDeltaBase(
            migrationBaseAmount,
            MAX_SQRT_PRICE,
            sqrtMigrationPrice
        )
        return getDeltaAmountQuoteUnsigned(
            MIN_SQRT_PRICE,
            sqrtMigrationPrice,
            liquidity,
            Rounding.Down
        )
    } else {
        throw new Error(ProgramError.InvalidMigrationOption)
    }
}

/**
 * Get the migration base amount per unit of migration quote at a sqrt price
 * @param sqrtMigrationPrice - The migration sqrt price
 * @param migratedCollectFeeMode - Migrated DAMM v2 collect fee mode. Compounding uses constant product.
 * @returns The migration base weight, unrounded
 */
export function getMigrationBaseWeight(
    sqrtMigrationPrice: bigint,
    migrationOption: MigrationOption,
    migratedCollectFeeMode: MigratedCollectFeeMode
): Decimal {
    const p = new Decimal(sqrtMigrationPrice.toString())
    if (
        migrationOption === MigrationOption.MET_DAMM ||
        migratedCollectFeeMode === MigratedCollectFeeMode.Compounding
    ) {
        return new Decimal(1).div(p.mul(p))
    }
    const maxSqrtPrice = new Decimal(MAX_SQRT_PRICE.toString())
    const minSqrtPrice = new Decimal(MIN_SQRT_PRICE.toString())
    return maxSqrtPrice.sub(p).div(p.sub(minSqrtPrice).mul(p).mul(maxSqrtPrice))
}

/** Quote rounds down and base rounds up, so the price stays at or below the budget ratio. */
export function getMigrationDepositAmounts(
    baseBudget: bigint,
    quoteBudget: bigint,
    baseAmount: bigint,
    quoteAmount: bigint
): [bigint, bigint] {
    if (baseAmount === baseBudget && quoteAmount === quoteBudget) {
        return [baseBudget, quoteBudget]
    }

    const baseSideBinds = baseAmount * quoteBudget <= quoteAmount * baseBudget
    const depositBase = baseSideBinds
        ? baseAmount
        : mulDiv(baseBudget, quoteAmount, quoteBudget, Rounding.Up)
    const depositQuote = baseSideBinds
        ? mulDiv(quoteBudget, baseAmount, baseBudget, Rounding.Down)
        : quoteAmount

    if (depositBase === 0n || depositQuote === 0n) {
        throw new Error(ProgramError.AmountIsZero)
    }
    return [depositBase, depositQuote]
}

const SPLIT_POSITION_DENOMINATOR = 1_000_000_000n

export type TransferFeeMigrationPositionSplit = {
    numerator: bigint
    secondPositionLiquidity: bigint
    secondPosition: 'partner' | 'creator'
}

function assertWholePercentage(name: string, percentage: number): void {
    if (!Number.isInteger(percentage) || percentage < 0 || percentage > 100) {
        throw new Error(`${name} must be an integer from 0 to 100`)
    }
}

/**
 * Liquidity moved into the second DAMM v2 position on a transfer-fee migration.
 * The percentage is the configured share, not the sum of the rounded liquidity buckets.
 */
export function getTransferFeeMigrationPositionSplit(params: {
    distributableLiquidity: bigint
    partnerLiquidityPercentage: number
    partnerPermanentLockedLiquidityPercentage: number
    partnerVestingPercentage: number
}): TransferFeeMigrationPositionSplit {
    assertWholePercentage(
        'partnerLiquidityPercentage',
        params.partnerLiquidityPercentage
    )
    assertWholePercentage(
        'partnerPermanentLockedLiquidityPercentage',
        params.partnerPermanentLockedLiquidityPercentage
    )
    assertWholePercentage(
        'partnerVestingPercentage',
        params.partnerVestingPercentage
    )

    const partnerPercentage =
        params.partnerLiquidityPercentage +
        params.partnerPermanentLockedLiquidityPercentage +
        params.partnerVestingPercentage
    if (partnerPercentage > 100) {
        throw new Error('Invalid liquidity percentage')
    }

    const liquidity = params.distributableLiquidity
    const partnerTotal =
        (liquidity * BigInt(params.partnerLiquidityPercentage)) / 100n +
        (liquidity * BigInt(params.partnerPermanentLockedLiquidityPercentage)) /
            100n +
        (liquidity * BigInt(params.partnerVestingPercentage)) / 100n
    const creatorTotal = liquidity - partnerTotal
    const secondPosition = partnerTotal > creatorTotal ? 'creator' : 'partner'
    const percentage =
        secondPosition === 'creator'
            ? 100 - partnerPercentage
            : partnerPercentage
    const numerator = (SPLIT_POSITION_DENOMINATOR / 100n) * BigInt(percentage)

    return {
        numerator,
        secondPositionLiquidity: mulDiv(
            liquidity,
            numerator,
            SPLIT_POSITION_DENOMINATOR,
            Rounding.Down
        ),
        secondPosition,
    }
}

function compoundingInitialSqrtPriceAndLiquidity(
    baseAmount: bigint,
    quoteAmount: bigint
): { sqrtPrice: bigint; liquidity: bigint } {
    if (baseAmount === 0n) {
        throw new Error(ProgramError.MathOverflow)
    }
    const shiftedQuote = quoteAmount << 128n
    const sqrtPrice = sqrt((shiftedQuote + baseAmount - 1n) / baseAmount)
    if (sqrtPrice < MIN_SQRT_PRICE || sqrtPrice > MAX_SQRT_PRICE) {
        throw new Error(
            'Invalid compounding parameters: the migration deposit sqrt price is out of range'
        )
    }
    const liquidity = sqrt(shiftedQuote / baseAmount) * baseAmount
    return { sqrtPrice, liquidity }
}

/**
 * Validate the compounding DAMM v2 deposit a config migrates with, after protocol and transfer fees.
 * Throws when the pool would start below dead liquidity or more than 1% away from the migration price.
 */
export function validateCompoundingMigrationDeposit(params: {
    migrationQuoteThreshold: bigint
    migrationFeePercentage: number
    migrationSqrtPrice: bigint
    baseTransferFee?: EpochTransferFee | null
    quoteTransferFee?: EpochTransferFee | null
}): void {
    const quoteAmount = getMigrationQuoteAmountFromThreshold(
        params.migrationQuoteThreshold,
        params.migrationFeePercentage
    )
    const baseAmount = constantProductBaseFromQuote(
        quoteAmount,
        params.migrationSqrtPrice
    )
    const [protocolBaseFee, protocolQuoteFee] = getProtocolMigrationFee(
        baseAmount,
        quoteAmount,
        params.migrationSqrtPrice,
        PROTOCOL_LIQUIDITY_MIGRATION_FEE_BPS,
        MigrationOption.MET_DAMM_V2,
        MigratedCollectFeeMode.Compounding
    )
    const excludedProtocolBase = baseAmount - protocolBaseFee
    const excludedProtocolQuote = quoteAmount - protocolQuoteFee
    const excludedTransferBase = calculateTransferFeeExcludedAmount(
        params.baseTransferFee ?? null,
        excludedProtocolBase
    ).amount
    const excludedTransferQuote = calculateTransferFeeExcludedAmount(
        params.quoteTransferFee ?? null,
        excludedProtocolQuote
    ).amount
    const [depositBase, depositQuote] = getMigrationDepositAmounts(
        excludedProtocolBase,
        excludedProtocolQuote,
        excludedTransferBase,
        excludedTransferQuote
    )
    const { sqrtPrice, liquidity } = compoundingInitialSqrtPriceAndLiquidity(
        depositBase,
        depositQuote
    )
    if (liquidity <= DAMM_V2_COMPOUNDING_DEAD_LIQUIDITY) {
        throw new Error('Insufficient liquidity for migration')
    }
    const priceGap =
        params.migrationSqrtPrice > sqrtPrice
            ? params.migrationSqrtPrice - sqrtPrice
            : sqrtPrice - params.migrationSqrtPrice
    const largerPrice =
        params.migrationSqrtPrice > sqrtPrice
            ? params.migrationSqrtPrice
            : sqrtPrice
    if (priceGap * 100n > largerPrice) {
        throw new Error(
            'Invalid curve: the compounding migration deposit is more than 1% away from the migration price'
        )
    }
}

const getLiquidity = (
    baseAmount: bigint,
    quoteAmount: bigint,
    minSqrtPrice: bigint,
    maxSqrtPrice: bigint
): bigint => {
    const liquidityFromBase = getInitialLiquidityFromDeltaBase(
        baseAmount,
        maxSqrtPrice,
        minSqrtPrice
    )
    const liquidityFromQuote = getInitialLiquidityFromDeltaQuote(
        quoteAmount,
        minSqrtPrice,
        maxSqrtPrice
    )
    return liquidityFromBase < liquidityFromQuote
        ? liquidityFromBase
        : liquidityFromQuote
}

/** One constant product segment that reaches migrationQuoteThreshold with swapAmount base. */
export const getFirstCurve = (
    migrationSqrtPrice: bigint,
    swapAmount: bigint,
    migrationQuoteThreshold: bigint
) => {
    // Swap_amount = L * (Pmax - Pmin) / (Pmax * Pmin)      (1)
    // Quote_amount = L * (Pmax - Pmin) / 2^128             (2)
    // From (1) and (2) => Pmin = Quote_amount * 2^128 / (Swap_amount * Pmax)
    const sqrtStartPrice =
        (migrationQuoteThreshold << 128n) / (swapAmount * migrationSqrtPrice)

    const liquidity = getLiquidity(
        swapAmount,
        migrationQuoteThreshold,
        sqrtStartPrice,
        migrationSqrtPrice
    )
    return {
        sqrtStartPrice,
        curve: [
            {
                sqrtPrice: migrationSqrtPrice,
                liquidity,
            },
        ],
    }
}

/** The base supply a curve needs: buffered swap base, migration base, locked vesting and leftover. */
export const getTotalSupplyFromCurve = (
    migrationQuoteThreshold: bigint,
    sqrtStartPrice: bigint,
    curve: Array<LiquidityDistributionParameters>,
    lockedVesting: LockedVestingParameters,
    migrationOption: MigrationOption,
    leftover: bigint,
    migrationFeePercent: number,
    migratedCollectFeeMode: MigratedCollectFeeMode = MigratedCollectFeeMode.QuoteToken
): bigint => {
    const sqrtMigrationPrice = getMigrationThresholdPrice(
        migrationQuoteThreshold,
        sqrtStartPrice,
        curve
    )
    const swapBaseAmount = getBaseTokenForSwap(
        sqrtStartPrice,
        sqrtMigrationPrice,
        curve
    )
    const swapBaseAmountBuffer = getSwapAmountWithBuffer(
        swapBaseAmount,
        sqrtStartPrice,
        curve
    )

    const migrationQuoteAmount = getMigrationQuoteAmountFromThreshold(
        migrationQuoteThreshold,
        migrationFeePercent
    )
    const migrationBaseAmount = getMigrationBaseToken(
        migrationQuoteAmount,
        sqrtMigrationPrice,
        migrationOption,
        migratedCollectFeeMode
    )
    return (
        swapBaseAmountBuffer +
        migrationBaseAmount +
        getTotalVestingAmount(lockedVesting) +
        leftover
    )
}

/**
 * The sqrt price at which the curve has taken migrationThreshold quote,
 * the program's get_migration_threshold_price (Rounding::Up per segment).
 */
export const getMigrationThresholdPrice = (
    migrationThreshold: bigint,
    sqrtStartPrice: bigint,
    curve: Array<LiquidityDistributionParameters>
): bigint =>
    getCurveBreakdown(migrationThreshold, sqrtStartPrice, curve).finalSqrtPrice

/**
 * Split a migration quote threshold across the curve segments.
 * A segment holds L * (√P_upper - √P_lower) quote, rounded up like the program.
 * Segments past the threshold get zero, and finalSqrtPrice is where the
 * threshold is reached.
 */
export const getCurveBreakdown = (
    migrationQuoteThreshold: bigint,
    sqrtStartPrice: bigint,
    curve: Array<LiquidityDistributionParameters>
): {
    segmentAmounts: bigint[]
    finalSqrtPrice: bigint
    totalAmount: bigint
} => {
    const points = liveCurve(curve)
    if (points.length === 0) {
        throw new Error('Curve is empty')
    }

    const segmentAmounts: bigint[] = []
    let remaining = migrationQuoteThreshold
    let lowerSqrtPrice = sqrtStartPrice
    let finalSqrtPrice = sqrtStartPrice

    for (const { sqrtPrice: upperSqrtPrice, liquidity } of points) {
        if (remaining === 0n) {
            segmentAmounts.push(0n)
            continue
        }

        const maxSegmentAmount = getDeltaAmountQuoteUnsigned256(
            lowerSqrtPrice,
            upperSqrtPrice,
            liquidity,
            Rounding.Up
        )

        if (maxSegmentAmount > remaining) {
            segmentAmounts.push(remaining)
            finalSqrtPrice = getNextSqrtPriceFromInput(
                lowerSqrtPrice,
                liquidity,
                remaining,
                false
            )
            remaining = 0n
        } else {
            segmentAmounts.push(maxSegmentAmount)
            finalSqrtPrice = upperSqrtPrice
            remaining -= maxSegmentAmount
            lowerSqrtPrice = upperSqrtPrice
        }
    }

    if (remaining !== 0n) {
        throw new Error(
            `${ProgramError.NotEnoughLiquidity}: the curve holds ${(migrationQuoteThreshold - remaining).toString()} quote, the threshold is ${migrationQuoteThreshold.toString()}`
        )
    }

    return {
        segmentAmounts,
        finalSqrtPrice,
        totalAmount: migrationQuoteThreshold,
    }
}

/** The swap base amount plus SWAP_BUFFER_PERCENTAGE, capped at the base the curve holds. */
export const getSwapAmountWithBuffer = (
    swapBaseAmount: bigint,
    sqrtStartPrice: bigint,
    curve: Array<LiquidityDistributionParameters>
): bigint => {
    const swapAmountBuffer =
        swapBaseAmount +
        (swapBaseAmount * BigInt(SWAP_BUFFER_PERCENTAGE)) / 100n
    const maxBaseAmountOnCurve = getBaseTokenForSwap(
        sqrtStartPrice,
        MAX_SQRT_PRICE,
        curve
    )
    const swapAmountWithBuffer =
        swapAmountBuffer < maxBaseAmountOnCurve
            ? swapAmountBuffer
            : maxBaseAmountOnCurve
    if (swapAmountWithBuffer > U64_MAX) {
        throw new Error(ProgramError.MathOverflow)
    }
    return swapAmountWithBuffer
}

// x = r * (100 - V - L) / (1 + r) with r = sqrt(initialMC / migrationMC) * (1 - f),
// V and L the vesting and leftover shares of the total supply in percent
function migrationSupplyPercentage(
    initialMarketCap: Decimal,
    migrationMarketCap: Decimal,
    feePercentage: number,
    totalVestingAmount: bigint,
    totalLeftover: bigint,
    totalTokenSupply: bigint
): Decimal {
    const r = initialMarketCap
        .div(migrationMarketCap)
        .sqrt()
        .mul(new Decimal(100 - feePercentage).div(100))
    const supply = new Decimal(totalTokenSupply.toString())
    const vestingPercentage = new Decimal(totalVestingAmount.toString())
        .mul(100)
        .div(supply)
    const leftoverPercentage = new Decimal(totalLeftover.toString())
        .mul(100)
        .div(supply)
    return r
        .mul(new Decimal(100).sub(vestingPercentage).sub(leftoverPercentage))
        .div(new Decimal(1).add(r))
}

/** Percentage of the supply on migration, with the migration fee taken off the deposit. */
export const getPercentageSupplyOnMigration = (
    initialMarketCap: Decimal,
    migrationMarketCap: Decimal,
    lockedVesting: LockedVestingParameters,
    totalLeftover: bigint,
    totalTokenSupply: bigint,
    migrationFeePercentage = 0
): number =>
    migrationSupplyPercentage(
        initialMarketCap,
        migrationMarketCap,
        migrationFeePercentage,
        getTotalVestingAmount(lockedVesting),
        totalLeftover,
        totalTokenSupply
    ).toNumber()

/** The quote amount at the migration market cap for a percentage of the supply. */
export const getMigrationQuoteAmount = (
    migrationMarketCap: Decimal,
    percentageSupplyOnMigration: Decimal
): Decimal => {
    return migrationMarketCap
        .mul(percentageSupplyOnMigration)
        .div(new Decimal(100))
}

/**
 * Two constant product segments through midSqrtPrice that reach
 * migrationQuoteThreshold with swapAmount base. isOk is false when a segment
 * would need negative liquidity.
 */
export const getTwoCurve = (
    migrationSqrtPrice: bigint,
    midSqrtPrice: bigint,
    initialSqrtPrice: bigint,
    swapAmount: bigint,
    migrationQuoteThreshold: bigint
) => {
    const p0 = new Decimal(initialSqrtPrice.toString())
    const p1 = new Decimal(midSqrtPrice.toString())
    const p2 = new Decimal(migrationSqrtPrice.toString())

    const a1 = new Decimal(1).div(p0).sub(new Decimal(1).div(p1))
    const b1 = new Decimal(1).div(p1).sub(new Decimal(1).div(p2))
    const c1 = new Decimal(swapAmount.toString())

    const a2 = p1.sub(p0)
    const b2 = p2.sub(p1)
    const c2 = new Decimal(migrationQuoteThreshold.toString()).mul(
        Decimal.pow(2, 128)
    )

    const l0 = c1
        .mul(b2)
        .sub(c2.mul(b1))
        .div(a1.mul(b2).sub(a2.mul(b1)))
    const l1 = c1
        .mul(a2)
        .sub(c2.mul(a1))
        .div(b1.mul(a2).sub(b2.mul(a1)))

    if (l0.isNeg() || l1.isNeg()) {
        return {
            isOk: false,
            sqrtStartPrice: 0n,
            curve: [],
        }
    }

    return {
        isOk: true,
        sqrtStartPrice: initialSqrtPrice,
        curve: [
            {
                sqrtPrice: midSqrtPrice,
                liquidity: BigInt(l0.floor().toFixed()),
            },
            {
                sqrtPrice: migrationSqrtPrice,
                liquidity: BigInt(l1.floor().toFixed()),
            },
        ],
    }
}

/** Supply split for a market cap pair: bonding curve, migration, leftover and locked vesting. */
export const getTokenomics = (
    initialMarketCap: Decimal,
    migrationMarketCap: Decimal,
    totalLockedVestingAmount: bigint,
    totalLeftover: bigint,
    totalTokenSupply: bigint
): {
    bondingCurveSupply: bigint
    migrationSupply: bigint
    leftoverSupply: bigint
    lockedVestingSupply: bigint
} => {
    const migrationSupply = fromDecimalToBigInt(
        migrationSupplyPercentage(
            initialMarketCap,
            migrationMarketCap,
            0,
            totalLockedVestingAmount,
            totalLeftover,
            totalTokenSupply
        )
            .mul(new Decimal(totalTokenSupply.toString()))
            .div(100)
    )

    return {
        bondingCurveSupply:
            totalTokenSupply -
            migrationSupply -
            totalLeftover -
            totalLockedVestingAmount,
        migrationSupply,
        leftoverSupply: totalLeftover,
        lockedVestingSupply: totalLockedVestingAmount,
    }
}

/**
 * The surplus the program pays out once the curve is complete: the quote
 * reserve above the migration threshold. Partner and creator share
 * PARTNER_AND_CREATOR_SURPLUS_SHARE percent of it, split by the creator
 * trading fee percentage with the creator rounded down, and the protocol
 * keeps the rest. Every amount is zero before the curve completes.
 */
export function getSurplusBreakdown(
    quoteReserve: bigint,
    migrationQuoteThreshold: bigint,
    creatorTradingFeePercentage: number
): { total: bigint; partner: bigint; creator: bigint; protocol: bigint } {
    if (quoteReserve < migrationQuoteThreshold) {
        return { total: 0n, partner: 0n, creator: 0n, protocol: 0n }
    }
    const total = quoteReserve - migrationQuoteThreshold
    const partnerAndCreator =
        (total * BigInt(PARTNER_AND_CREATOR_SURPLUS_SHARE)) / 100n
    const creator =
        (partnerAndCreator * BigInt(creatorTradingFeePercentage)) / 100n
    return {
        total,
        partner: partnerAndCreator - creator,
        creator,
        protocol: total - partnerAndCreator,
    }
}
