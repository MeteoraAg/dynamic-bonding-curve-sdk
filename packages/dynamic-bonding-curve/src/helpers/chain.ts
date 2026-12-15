import type {
    Address,
    GetAccountInfoApi,
    GetBlockTimeApi,
    GetEpochInfoApi,
    GetMinimumBalanceForRentExemptionApi,
    GetMultipleAccountsApi,
    GetProgramAccountsApi,
    GetSlotApi,
    Rpc,
} from '@solana/kit'
import { ActivationType } from '../types'
import { convertToLamports } from './utils'
import { getTokenDecimals } from './token'

/**
 * The RPC methods the SDK calls. Reads carry no commitment of their own: they
 * use the default the RPC was created with.
 */
export type DbcRpc = Rpc<
    GetAccountInfoApi &
        GetBlockTimeApi &
        GetEpochInfoApi &
        GetMinimumBalanceForRentExemptionApi &
        GetMultipleAccountsApi &
        GetProgramAccountsApi &
        GetSlotApi
>

/** The current slot, or the block time of the current slot, depending on activationType. */
export async function getCurrentPoint(
    rpc: DbcRpc,
    activationType: ActivationType
): Promise<bigint> {
    const currentSlot = await rpc.getSlot().send()
    if (activationType === ActivationType.Slot) {
        return currentSlot
    }

    // The RPC answers null when it has no block time for the slot, which the Kit return type leaves out.
    const currentTime = await rpc.getBlockTime(currentSlot).send()
    if (currentTime === null) {
        throw new Error(`Block time is unavailable for slot ${currentSlot}`)
    }
    return currentTime
}

/** Convert a UI amount to lamports using the mint's on-chain decimals. */
export async function prepareSwapAmountParam(
    amount: number,
    mintAddress: Address,
    rpc: DbcRpc
): Promise<bigint> {
    return convertToLamports(amount, await getTokenDecimals(rpc, mintAddress))
}
