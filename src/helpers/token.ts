import {
    AccountRole,
    createAddressWithSeed,
    fetchEncodedAccount,
    fetchEncodedAccounts,
    unwrapOption,
    type Account,
    type Address,
    type Instruction,
    type TransactionSigner,
} from '@solana/kit'
import {
    getAllocateWithSeedInstruction,
    getTransferSolInstruction,
} from '@solana-program/system'
import {
    fetchMaybeMint,
    findAssociatedTokenPda,
    getCloseAccountInstruction,
    getCreateAssociatedTokenIdempotentInstruction,
    getInitializeAccount3Instruction,
    getSyncNativeInstructionDataEncoder,
    getTokenSize,
    TOKEN_2022_PROGRAM_ADDRESS,
    TOKEN_PROGRAM_ADDRESS,
    type Mint,
} from '@solana-program/token-2022'
import { DEFAULT_ADDRESS, NATIVE_MINT, NATIVE_MINT_2022 } from '../constants'
import { getTransferFeeConfig, isZeroTransferFee } from '../math/transferFee'
import { type PoolConfig, type QuoteTransferFees, TokenType } from '../types'
import type { DbcRpc } from './chain'
import { isNativeSol } from './utils'

export async function findAssociatedTokenAccount(
    mint: Address,
    owner: Address,
    tokenProgram: Address
): Promise<Address> {
    const [account] = await findAssociatedTokenPda({
        mint,
        owner,
        tokenProgram,
    })
    return account
}

/**
 * ATAs for several (mint, owner) pairs and the create instructions for the missing ones.
 * A wrapped SOL account always gets one: the unwrap closes it, and a later
 * instruction in the same transaction has to find it open.
 * Off-curve owners (PDAs) are allowed.
 */
export async function getOrCreateATAs(
    rpc: DbcRpc,
    payer: TransactionSigner,
    accounts: { mint: Address; owner: Address; tokenProgram: Address }[]
): Promise<{ addresses: Address[]; instructions: Instruction[] }> {
    const addresses = await Promise.all(
        accounts.map(({ mint, owner, tokenProgram }) =>
            findAssociatedTokenAccount(mint, owner, tokenProgram)
        )
    )
    const existing = await fetchEncodedAccounts(rpc, addresses)

    return {
        addresses,
        instructions: accounts.flatMap(({ mint, owner, tokenProgram }, i) => {
            const account = existing[i]
            if (
                account.exists &&
                account.programAddress === tokenProgram &&
                !isNativeSol(mint)
            ) {
                return []
            }
            return [
                getCreateAssociatedTokenIdempotentInstruction({
                    payer,
                    ata: addresses[i],
                    owner,
                    mint,
                    tokenProgram,
                }),
            ]
        }),
    }
}

/**
 * The owner's ATA for a mint, with an idempotent create instruction when the
 * account does not exist yet or the mint is wrapped SOL. Off-curve owners
 * (PDAs) are allowed.
 */
export async function getOrCreateATAInstruction(
    rpc: DbcRpc,
    tokenMint: Address,
    owner: Address,
    payer: TransactionSigner,
    tokenProgram: Address
): Promise<{ ataPubkey: Address; ix?: Instruction }> {
    const {
        addresses: [ataPubkey],
        instructions: [ix],
    } = await getOrCreateATAs(rpc, payer, [
        { mint: tokenMint, owner, tokenProgram },
    ])
    return { ataPubkey, ix }
}

/** Close the owner's wrapped SOL ATA and send the lamports to receiver. */
export async function unwrapSOLInstruction(
    owner: TransactionSigner,
    receiver: Address
): Promise<Instruction> {
    return getCloseAccountInstruction(
        {
            account: await findAssociatedTokenAccount(
                NATIVE_MINT,
                owner.address,
                TOKEN_PROGRAM_ADDRESS
            ),
            destination: receiver,
            owner,
        },
        { programAddress: TOKEN_PROGRAM_ADDRESS }
    )
}

/** Transfer lamports into an existing wrapped SOL account and sync its balance. */
export function wrapSOLInstruction(
    from: TransactionSigner,
    to: Address,
    amount: bigint
): Instruction[] {
    return [
        getTransferSolInstruction({ source: from, destination: to, amount }),
        // The client's SyncNative builder adds the rent sysvar, which the SPL
        // Token program does not read.
        {
            programAddress: TOKEN_PROGRAM_ADDRESS,
            accounts: [{ address: to, role: AccountRole.WRITABLE }],
            data: getSyncNativeInstructionDataEncoder().encode({}),
        },
    ]
}

/** Fetch a mint owned by either token program. */
export async function fetchMint(
    rpc: DbcRpc,
    address: Address
): Promise<Account<Mint>> {
    const mint = await fetchMaybeMint(rpc, address)
    if (!mint.exists) {
        throw new Error(`Mint account ${address} not found`)
    }
    return mint
}

export async function getTokenDecimals(
    rpc: DbcRpc,
    mintAddress: Address
): Promise<number> {
    return (await fetchMint(rpc, mintAddress)).data.decimals
}

/** The token program for a DBC token type or token flag. */
export function getTokenProgram(tokenType: TokenType): Address {
    return tokenType === TokenType.SPLToken
        ? TOKEN_PROGRAM_ADDRESS
        : TOKEN_2022_PROGRAM_ADDRESS
}

/** The DBC token type of an existing mint, from the program that owns it. */
export async function getTokenType(
    rpc: DbcRpc,
    tokenMint: Address
): Promise<TokenType> {
    const account = await fetchEncodedAccount(rpc, tokenMint)
    if (!account.exists) {
        throw new Error(`Mint account ${tokenMint} not found`)
    }
    return account.programAddress === TOKEN_PROGRAM_ADDRESS
        ? TokenType.SPLToken
        : TokenType.Token2022
}

/**
 * Whether a mint has a non-zero transfer fee, active or scheduled, or a
 * transfer fee config authority; the program's has_transfer_fee_or_config_authority.
 */
export function hasTransferFeeOrConfigAuthority(
    mint: Account<Mint>,
    currentEpoch: bigint
): boolean {
    const transferFeeConfig = getTransferFeeConfig(mint)
    if (!transferFeeConfig) {
        return false
    }
    if (transferFeeConfig.transferFeeConfigAuthority !== DEFAULT_ADDRESS) {
        return true
    }

    const { olderTransferFee, newerTransferFee } = transferFeeConfig
    if (currentEpoch < newerTransferFee.epoch) {
        return (
            !isZeroTransferFee(olderTransferFee) ||
            !isZeroTransferFee(newerTransferFee)
        )
    }
    return !isZeroTransferFee(newerTransferFee)
}

/**
 * Whether a quote mint is supported without a token badge: SPL Token mints,
 * and Token-2022 mints whose only extensions are metadata and a zero
 * transfer fee with no config authority.
 */
export function isSupportedQuoteMint(
    mint: Account<Mint>,
    currentEpoch: bigint
): boolean {
    if (mint.address === NATIVE_MINT_2022) {
        throw new Error('Token-2022 native mint is not supported as quote mint')
    }

    const supportedExtensions = [
        'MetadataPointer',
        'TokenMetadata',
        'TransferFeeConfig',
    ]
    const extensions = unwrapOption(mint.data.extensions) ?? []
    return (
        extensions.every((extension) =>
            supportedExtensions.includes(extension.__kind)
        ) && !hasTransferFeeOrConfigAuthority(mint, currentEpoch)
    )
}

/**
 * The decoded quote mint, optional base mint and current epoch a swap quote
 * needs. Before the config exists, pass `{ quoteMint, quoteTokenFlag }` as
 * config. Empty when the quote mint is SPL Token and no baseMint is given,
 * since neither side can then carry a transfer fee.
 */
export async function getSwapQuoteTransferFees(
    rpc: DbcRpc,
    config: Pick<PoolConfig, 'quoteMint' | 'quoteTokenFlag'>,
    options: { baseMint?: Address } = {}
): Promise<QuoteTransferFees> {
    const quoteIsToken2022 = config.quoteTokenFlag === TokenType.Token2022
    if (!quoteIsToken2022 && !options.baseMint) {
        return {}
    }

    const [epochInfo, quoteMint, baseMint] = await Promise.all([
        rpc.getEpochInfo().send(),
        quoteIsToken2022 ? fetchMint(rpc, config.quoteMint) : undefined,
        options.baseMint ? fetchMint(rpc, options.baseMint) : undefined,
    ])

    return {
        ...(quoteMint ? { quoteMint } : {}),
        ...(baseMint ? { baseMint } : {}),
        currentEpoch: epochInfo.epoch,
    }
}

/**
 * A wrapped SOL account derived from `owner` and `seed`, to open before and
 * close to `destination` after the instructions that fill it, so its balance
 * arrives at `destination` as SOL with the account's rent.
 */
export async function getTemporaryWrappedSolAccount(params: {
    rpc: DbcRpc
    payer: TransactionSigner
    owner: TransactionSigner
    seed: string
    destination: Address
    tokenProgram: Address
}): Promise<{
    address: Address
    openInstructions: Instruction[]
    closeInstruction: Instruction
}> {
    const { rpc, payer, owner, seed, destination, tokenProgram } = params
    const address = await createAddressWithSeed({
        baseAddress: owner.address,
        seed,
        programAddress: tokenProgram,
    })
    const accountSize = getTokenSize()
    return {
        address,
        // createAccountWithSeed fails once anyone sends lamports to this
        // address, so fund and allocate it separately
        openInstructions: [
            getTransferSolInstruction({
                source: payer,
                destination: address,
                amount: await rpc
                    .getMinimumBalanceForRentExemption(BigInt(accountSize))
                    .send(),
            }),
            getAllocateWithSeedInstruction({
                newAccount: address,
                baseAccount: owner,
                base: owner.address,
                seed,
                space: accountSize,
                programAddress: tokenProgram,
            }),
            getInitializeAccount3Instruction(
                { account: address, mint: NATIVE_MINT, owner: owner.address },
                { programAddress: tokenProgram }
            ),
        ],
        closeInstruction: getCloseAccountInstruction(
            { account: address, destination, owner },
            { programAddress: tokenProgram }
        ),
    }
}
