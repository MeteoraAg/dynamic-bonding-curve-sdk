import {
    AccountRole,
    address,
    type AccountMeta,
    type Address,
    type Instruction,
    type TransactionSigner,
} from '@solana/kit'
import { getCurrentPoint, type DbcRpc } from './chain'
import {
    getOrCreateATAInstruction,
    getTemporaryWrappedSolAccount,
    unwrapSOLInstruction,
    wrapSOLInstruction,
} from './token'
import { isNativeSol } from './utils'
import { isRateLimiterApplied } from '../math/poolFees/rateLimiter'
import {
    ActivationType,
    BaseFeeMode,
    type BaseFee,
    TradeDirection,
} from '../types'

const SYSVAR_INSTRUCTIONS_ADDRESS = address(
    'Sysvar1nstructions1111111111111111111111111'
)

// seed of the owner-derived wrapped SOL account that carries a SOL output to
// another wallet, opened and closed in the same transaction
const SWAP_WSOL_SEED = 'dbc-swap-wsol'

/**
 * Whether the rate limiter applies to a swap right now, for callers who build
 * the swap instruction themselves and have to pass the instructions sysvar.
 */
export async function rateLimiterApplied(params: {
    rpc: DbcRpc
    baseFee: BaseFee
    activationType: ActivationType
    activationPoint: bigint
    swapBaseForQuote: boolean
}): Promise<boolean> {
    const { baseFee } = params
    if (baseFee.baseFeeMode !== BaseFeeMode.RateLimiter) {
        return false
    }

    const currentPoint = await getCurrentPoint(
        params.rpc,
        params.activationType
    )
    return isRateLimiterApplied(
        currentPoint,
        params.activationPoint,
        params.swapBaseForQuote
            ? TradeDirection.BaseToQuote
            : TradeDirection.QuoteToBase,
        baseFee.secondFactor,
        baseFee.thirdFactor,
        BigInt(baseFee.firstFactor)
    )
}

/** Create the input and output token accounts of a swap, wrap and unwrap SOL, and add the instructions sysvar. */
export async function prepareSwapAccounts(params: {
    rpc: DbcRpc
    payer: TransactionSigner
    inputOwner: TransactionSigner
    outputOwner: Address
    unwrapAuthority: TransactionSigner
    inputMint: Address
    outputMint: Address
    inputTokenProgram: Address
    outputTokenProgram: Address
    wrapAmount: bigint
    includeInstructionSysvar: boolean
}): Promise<{
    inputTokenAccount: Address
    outputTokenAccount: Address
    preInstructions: Instruction[]
    postInstructions: Instruction[]
    remainingAccounts: AccountMeta[]
}> {
    // Closing another wallet's wrapped SOL account needs its signature, so a
    // SOL output for another wallet goes through a temporary account of the
    // owner's that closes to it.
    const solToOtherWallet =
        isNativeSol(params.outputMint) &&
        params.outputOwner !== params.unwrapAuthority.address
    const [{ ataPubkey: inputTokenAccount, ix: createInputAtaIx }, output] =
        await Promise.all([
            getOrCreateATAInstruction(
                params.rpc,
                params.inputMint,
                params.inputOwner.address,
                params.payer,
                params.inputTokenProgram
            ),
            solToOtherWallet
                ? getTemporaryWrappedSolAccount({
                      rpc: params.rpc,
                      payer: params.payer,
                      owner: params.unwrapAuthority,
                      seed: SWAP_WSOL_SEED,
                      destination: params.outputOwner,
                      tokenProgram: params.outputTokenProgram,
                  })
                : getOrCreateATAInstruction(
                      params.rpc,
                      params.outputMint,
                      params.outputOwner,
                      params.payer,
                      params.outputTokenProgram
                  ).then(({ ataPubkey, ix }) => ({
                      address: ataPubkey,
                      openInstructions: ix ? [ix] : [],
                      closeInstruction: undefined,
                  })),
        ])

    const preInstructions: Instruction[] = []
    if (createInputAtaIx) {
        preInstructions.push(createInputAtaIx)
    }
    preInstructions.push(...output.openInstructions)
    if (isNativeSol(params.inputMint)) {
        preInstructions.push(
            ...wrapSOLInstruction(
                params.inputOwner,
                inputTokenAccount,
                params.wrapAmount
            )
        )
    }

    const unwrapsOutput = isNativeSol(params.outputMint) && !solToOtherWallet
    const postInstructions: Instruction[] = []
    if (isNativeSol(params.inputMint) || unwrapsOutput) {
        postInstructions.push(
            await unwrapSOLInstruction(
                params.unwrapAuthority,
                params.unwrapAuthority.address
            )
        )
    }
    if (output.closeInstruction) {
        postInstructions.push(output.closeInstruction)
    }

    const remainingAccounts: AccountMeta[] = params.includeInstructionSysvar
        ? [
              {
                  address: SYSVAR_INSTRUCTIONS_ADDRESS,
                  role: AccountRole.READONLY,
              },
          ]
        : []

    return {
        inputTokenAccount,
        outputTokenAccount: output.address,
        preInstructions,
        postInstructions,
        remainingAccounts,
    }
}
