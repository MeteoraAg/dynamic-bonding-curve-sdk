import { unwrapOption, type Account } from '@solana/kit'
import type { Mint } from '@solana-program/token-2022'
import { MAX_BASIS_POINT, U64_MAX } from '../constants'
import {
    type QuotePoolConfig,
    type QuoteTransferFees,
    TokenType,
} from '../types'
import { ProgramError } from './errors'

export type EpochTransferFee = {
    transferFeeBasisPoints: number
    maximumFee: bigint
}

export type TransferFeeAmount = {
    amount: bigint
    transferFee: bigint
}

/** Token-2022 charges min(amount * bps / 10_000, maximumFee), so either being zero means no fee. */
export function isZeroTransferFee(
    transferFee: EpochTransferFee | null
): boolean {
    if (!transferFee || transferFee.transferFeeBasisPoints === 0) {
        return true
    }
    return transferFee.maximumFee === 0n
}

/** A DBC base mint's fee has no cap, so the config only stores the basis points. */
export function getBaseTransferFee(
    transferFeeBasisPoints: number
): EpochTransferFee | null {
    if (!transferFeeBasisPoints) {
        return null
    }
    return {
        transferFeeBasisPoints,
        maximumFee: U64_MAX,
    }
}

/** Flag 1 is a TransferFeeConfig, including at 0 basis points. */
function getConfigBaseTransferFee(
    config: Pick<QuotePoolConfig, 'transferFeeFlag' | 'transferFeeBasisPoints'>
): EpochTransferFee | null {
    if (config.transferFeeFlag !== 1) {
        return null
    }
    return {
        transferFeeBasisPoints: config.transferFeeBasisPoints,
        maximumFee: U64_MAX,
    }
}

export function getTransferFeeConfig(mint: Account<Mint>) {
    return unwrapOption(mint.data.extensions)?.find(
        (extension) => extension.__kind === 'TransferFeeConfig'
    )
}

/** The mint's transfer fee in currentEpoch, or null when the mint has no TransferFeeConfig. */
export function getEpochTransferFee(
    mint: Account<Mint>,
    currentEpoch: bigint
): EpochTransferFee | null {
    const transferFeeConfig = getTransferFeeConfig(mint)
    if (!transferFeeConfig) {
        return null
    }
    const epochFee =
        currentEpoch >= transferFeeConfig.newerTransferFee.epoch
            ? transferFeeConfig.newerTransferFee
            : transferFeeConfig.olderTransferFee
    return {
        transferFeeBasisPoints: epochFee.transferFeeBasisPoints,
        maximumFee: epochFee.maximumFee,
    }
}

// a mint address has no extensions to read the fee from
function assertMintAccount(
    mint: Account<Mint>,
    name: 'baseMint' | 'quoteMint'
): void {
    if (typeof mint === 'string') {
        throw new Error(
            `${name} must be the decoded Mint account, not its address, use getSwapQuoteTransferFees`
        )
    }
}

/**
 * The transfer fees on the input and output side of a swap. The base fee
 * comes from baseMint, then baseTransferFeeBasisPoints, then the config; the
 * quote fee has to come from the quote mint account.
 */
export function resolveSwapTransferFees(
    config: Pick<
        QuotePoolConfig,
        | 'quoteTokenFlag'
        | 'quoteMint'
        | 'transferFeeFlag'
        | 'transferFeeBasisPoints'
    >,
    swapBaseForQuote: boolean,
    transferFees?: QuoteTransferFees
): { input: EpochTransferFee | null; output: EpochTransferFee | null } {
    let base: EpochTransferFee | null
    if (transferFees?.baseMint) {
        assertMintAccount(transferFees.baseMint, 'baseMint')
        if (transferFees.currentEpoch === undefined) {
            throw new Error('currentEpoch is required to quote a transfer fee')
        }
        base = getEpochTransferFee(
            transferFees.baseMint,
            transferFees.currentEpoch
        )
    } else if (transferFees?.baseTransferFeeBasisPoints !== undefined) {
        base = getBaseTransferFee(transferFees.baseTransferFeeBasisPoints)
    } else {
        base = getConfigBaseTransferFee(config)
    }

    let quote: EpochTransferFee | null = null
    if (transferFees?.quoteMint) {
        assertMintAccount(transferFees.quoteMint, 'quoteMint')
        if (
            config.quoteMint &&
            transferFees.quoteMint.address !== config.quoteMint
        ) {
            throw new Error('quoteMint does not match config.quoteMint')
        }
        if (transferFees.currentEpoch === undefined) {
            throw new Error('currentEpoch is required to quote a transfer fee')
        }
        quote = getEpochTransferFee(
            transferFees.quoteMint,
            transferFees.currentEpoch
        )
    } else if (config.quoteTokenFlag === TokenType.Token2022) {
        throw new Error(
            'quoteMint and currentEpoch are required for a Token-2022 quote mint, use getSwapQuoteTransferFees'
        )
    }

    return swapBaseForQuote
        ? { input: base, output: quote }
        : { input: quote, output: base }
}

/** The amount received after the transfer fee and the fee; spl-token-2022's calculate_fee. */
export function calculateTransferFeeExcludedAmount(
    transferFee: EpochTransferFee | null,
    includedAmount: bigint
): TransferFeeAmount {
    if (
        !transferFee ||
        isZeroTransferFee(transferFee) ||
        includedAmount === 0n
    ) {
        return { amount: includedAmount, transferFee: 0n }
    }

    const oneInBasisPoints = BigInt(MAX_BASIS_POINT)
    const rawFee =
        (includedAmount * BigInt(transferFee.transferFeeBasisPoints) +
            oneInBasisPoints -
            1n) /
        oneInBasisPoints
    const fee =
        rawFee > transferFee.maximumFee ? transferFee.maximumFee : rawFee
    return {
        amount: includedAmount - fee,
        transferFee: fee,
    }
}

// spl-token-2022's calculate_pre_fee_amount
function calculatePreFeeAmount(
    transferFee: EpochTransferFee,
    excludedAmount: bigint
): bigint {
    if (excludedAmount === 0n || isZeroTransferFee(transferFee)) {
        return excludedAmount
    }
    if (transferFee.transferFeeBasisPoints === MAX_BASIS_POINT) {
        return excludedAmount + transferFee.maximumFee
    }

    const oneInBasisPoints = BigInt(MAX_BASIS_POINT)
    const denominator =
        oneInBasisPoints - BigInt(transferFee.transferFeeBasisPoints)
    const rawPreFeeAmount =
        (excludedAmount * oneInBasisPoints + denominator - 1n) / denominator
    if (rawPreFeeAmount - excludedAmount >= transferFee.maximumFee) {
        return excludedAmount + transferFee.maximumFee
    }
    return rawPreFeeAmount
}

/**
 * The amount to send so that excludedAmount arrives after the transfer fee,
 * and the fee; the program's calculate_transfer_fee_included_amount.
 */
export function calculateTransferFeeIncludedAmount(
    transferFee: EpochTransferFee | null,
    excludedAmount: bigint
): TransferFeeAmount {
    if (excludedAmount === 0n) {
        return { amount: 0n, transferFee: 0n }
    }
    if (!transferFee || isZeroTransferFee(transferFee)) {
        return { amount: excludedAmount, transferFee: 0n }
    }

    const preFeeAmount = calculatePreFeeAmount(transferFee, excludedAmount)
    if (preFeeAmount > U64_MAX) {
        throw new Error(ProgramError.MathOverflow)
    }
    const fee = calculateTransferFeeExcludedAmount(
        transferFee,
        preFeeAmount
    ).transferFee
    const includedAmount = excludedAmount + fee
    const verification = calculateTransferFeeExcludedAmount(
        transferFee,
        includedAmount
    ).transferFee
    if (fee !== verification) {
        throw new Error(ProgramError.FeeInverseIsIncorrect)
    }

    return { amount: includedAmount, transferFee: fee }
}
