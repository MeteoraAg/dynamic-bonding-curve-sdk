import {
    createSolanaRpcFromTransport,
    getBase58Encoder,
    getBase64Decoder,
    getBase64Encoder,
    type Address,
    type ReadonlyUint8Array,
} from '@solana/kit'
import type { LiteSVM } from 'litesvm'
import type { DbcRpc } from '../../src/helpers'

type JsonRpcRequest = {
    jsonrpc: '2.0'
    id: string | number
    method: string
    params?: unknown[]
}

type JsonRpcResponse = {
    jsonrpc: '2.0'
    id: string | number
    result?: unknown
    error?: { code: number; message: string }
}

type ProgramAccountFilter =
    | { dataSize: number | bigint }
    | {
          memcmp: {
              offset: number | bigint
              bytes: string
              encoding?: 'base58' | 'base64'
          }
      }

const METHOD_NOT_FOUND = -32601

function encodeAccount(svm: LiteSVM, address: Address) {
    const account = svm.getAccount(address)
    if (!account.exists) {
        return null
    }
    return {
        lamports: account.lamports,
        owner: account.programAddress,
        data: [getBase64Decoder().decode(account.data), 'base64'],
        executable: account.executable,
        rentEpoch: 0,
        space: account.data.length,
    }
}

function matchesFilter(
    data: ReadonlyUint8Array,
    filter: ProgramAccountFilter
): boolean {
    if ('dataSize' in filter) {
        return data.length === Number(filter.dataSize)
    }
    const { offset, bytes, encoding = 'base58' } = filter.memcmp
    const expected = (
        encoding === 'base58' ? getBase58Encoder() : getBase64Encoder()
    ).encode(bytes)
    const start = Number(offset)
    return (
        data.length >= start + expected.length &&
        expected.every((byte, index) => data[start + index] === byte)
    )
}

function respond(svm: LiteSVM, request: JsonRpcRequest): JsonRpcResponse {
    const { id, method } = request
    const params = request.params ?? []
    const clock = svm.getClock()
    const context = { slot: Number(clock.slot) }
    const ok = (result: unknown): JsonRpcResponse => ({
        jsonrpc: '2.0',
        id,
        result,
    })

    switch (method) {
        case 'getAccountInfo':
            return ok({
                context,
                value: encodeAccount(svm, params[0] as Address),
            })
        case 'getMultipleAccounts':
            return ok({
                context,
                value: (params[0] as Address[]).map((address) =>
                    encodeAccount(svm, address)
                ),
            })
        case 'getSlot':
            return ok(context.slot)
        case 'getBlockTime':
            return ok(Number(clock.unixTimestamp))
        case 'getEpochInfo': {
            const { slotsPerEpoch } = svm.getEpochSchedule()
            return ok({
                absoluteSlot: context.slot,
                blockHeight: context.slot,
                epoch: Number(clock.epoch),
                slotIndex: Number(clock.slot % slotsPerEpoch),
                slotsInEpoch: Number(slotsPerEpoch),
                transactionCount: null,
            })
        }
        case 'getMinimumBalanceForRentExemption':
            return ok(
                Number(
                    svm.minimumBalanceForRentExemption(
                        BigInt(params[0] as number)
                    )
                )
            )
        case 'getProgramAccounts': {
            const filters =
                (params[1] as { filters?: ProgramAccountFilter[] } | undefined)
                    ?.filters ?? []
            return ok(
                svm
                    .getProgramAccounts(params[0] as Address)
                    .filter((account) =>
                        filters.every((filter) =>
                            matchesFilter(account.data, filter)
                        )
                    )
                    .map((account) => ({
                        pubkey: account.address,
                        account: encodeAccount(svm, account.address),
                    }))
            )
        }
        default:
            return {
                jsonrpc: '2.0',
                id,
                error: {
                    code: METHOD_NOT_FOUND,
                    message: `LiteSVM RPC does not support method: ${method}`,
                },
            }
    }
}

/**
 * A Kit RPC whose JSON-RPC transport is served from LiteSVM state, so the SDK
 * reads the local bank instead of a live RPC node.
 */
export function createSvmRpc(svm: LiteSVM): DbcRpc {
    return createSolanaRpcFromTransport(
        async <TResponse>({ payload }: { payload: unknown }) =>
            respond(svm, payload as JsonRpcRequest) as TResponse
    )
}
