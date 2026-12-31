import {
    AccountRole,
    address,
    getAddressEncoder,
    getProgramDerivedAddress,
    getU32Decoder,
    type AccountMeta,
    type AccountSignerMeta,
    type Address,
    type Instruction,
    type TransactionSigner,
} from '@solana/kit'
import { SYSTEM_PROGRAM_ADDRESS } from '@solana-program/system'
import {
    ASSOCIATED_TOKEN_PROGRAM_ADDRESS,
    TOKEN_2022_PROGRAM_ADDRESS,
} from '@solana-program/token-2022'
import type { LiteSVM } from 'litesvm'
import type { TransferHookRemainingAccounts } from '../../src'
import {
    AccountsType,
    type TransferHookAccountsInfo,
} from '../../src/generated/dynamic-bonding-curve'

export const TRANSFER_HOOK_COUNTER_PROGRAM_ID = address(
    'EBZDYx7599krFc4m2govwBdZcicr4GgepqC78m71nsHS'
)

// Discriminators from tests/idl/transfer-hook-counter/idl.json.
const INITIALIZE_EXTRA_ACCOUNT_META_LIST_DISCRIMINATOR = new Uint8Array([
    92, 197, 174, 197, 41, 124, 19, 3,
])
const COUNTER_ACCOUNT_DISCRIMINATOR_LENGTH = 8

export async function deriveExtraAccountMetaList(
    mint: Address
): Promise<Address> {
    const [extraAccountMetaList] = await getProgramDerivedAddress({
        programAddress: TRANSFER_HOOK_COUNTER_PROGRAM_ID,
        seeds: ['extra-account-metas', getAddressEncoder().encode(mint)],
    })

    return extraAccountMetaList
}

export async function deriveCounterAccount(mint: Address): Promise<Address> {
    const [counterAccount] = await getProgramDerivedAddress({
        programAddress: TRANSFER_HOOK_COUNTER_PROGRAM_ID,
        seeds: ['counter', getAddressEncoder().encode(mint)],
    })

    return counterAccount
}

export async function initializeExtraAccountMetaListInstruction(params: {
    payer: TransactionSigner
    mint: Address
}): Promise<
    Instruction<Address, readonly (AccountMeta | AccountSignerMeta)[]>
> {
    const { payer, mint } = params

    return {
        programAddress: TRANSFER_HOOK_COUNTER_PROGRAM_ID,
        accounts: [
            {
                address: payer.address,
                role: AccountRole.WRITABLE_SIGNER,
                signer: payer,
            },
            {
                address: await deriveExtraAccountMetaList(mint),
                role: AccountRole.WRITABLE,
            },
            { address: mint, role: AccountRole.READONLY },
            {
                address: await deriveCounterAccount(mint),
                role: AccountRole.WRITABLE,
            },
            {
                address: TOKEN_2022_PROGRAM_ADDRESS,
                role: AccountRole.READONLY,
            },
            {
                address: ASSOCIATED_TOKEN_PROGRAM_ADDRESS,
                role: AccountRole.READONLY,
            },
            { address: SYSTEM_PROGRAM_ADDRESS, role: AccountRole.READONLY },
        ],
        data: INITIALIZE_EXTRA_ACCOUNT_META_LIST_DISCRIMINATOR,
    }
}

export async function getTransferHookRemainingAccounts(
    mint: Address,
    accountTypes = [AccountsType.TransferHookBase]
): Promise<TransferHookRemainingAccounts> {
    const accountMetas = await getTransferHookCounterAccountMetas(mint)
    const transferHookAccountsInfo: TransferHookAccountsInfo = {
        slices: accountTypes.map((accountsType) => ({
            accountsType,
            length: accountMetas.length,
        })),
    }

    return {
        transferHookAccountsInfo,
        transferHookAccounts: accountTypes.flatMap(() => accountMetas),
    }
}

export async function getCounterValue(
    svm: LiteSVM,
    mint: Address
): Promise<number> {
    const account = svm.getAccount(await deriveCounterAccount(mint))
    if (!account.exists) {
        throw new Error('counter account not found')
    }

    return getU32Decoder().decode(
        account.data,
        COUNTER_ACCOUNT_DISCRIMINATOR_LENGTH
    )
}

async function getTransferHookCounterAccountMetas(
    mint: Address
): Promise<AccountMeta[]> {
    return [
        {
            address: await deriveExtraAccountMetaList(mint),
            role: AccountRole.READONLY,
        },
        {
            address: await deriveCounterAccount(mint),
            role: AccountRole.WRITABLE,
        },
        {
            address: TRANSFER_HOOK_COUNTER_PROGRAM_ID,
            role: AccountRole.READONLY,
        },
    ]
}
