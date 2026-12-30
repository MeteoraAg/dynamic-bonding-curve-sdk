import {
    generateKeyPairSigner,
    lamports,
    type Address,
    type KeyPairSigner,
} from '@solana/kit'
import { getCreateAccountInstruction } from '@solana-program/system'
import {
    findAssociatedTokenPda,
    getCreateAssociatedTokenInstruction,
    getInitializeMint2Instruction,
    getMintEncoder,
    getMintSize,
    getMintToInstruction,
    getTokenDecoder,
    TOKEN_PROGRAM_ADDRESS,
} from '@solana-program/token-2022'
import type { LiteSVM } from 'litesvm'
import { NATIVE_MINT } from '../../src'
import { sendTransaction } from './svm'

export async function createMint(
    svm: LiteSVM,
    payer: KeyPairSigner,
    decimals: number,
    tokenProgram: Address = TOKEN_PROGRAM_ADDRESS
): Promise<Address> {
    const mint = await generateKeyPairSigner()
    const space = getMintSize()
    await sendTransaction(
        svm,
        [
            getCreateAccountInstruction({
                payer,
                newAccount: mint,
                lamports: svm.minimumBalanceForRentExemption(BigInt(space)),
                space,
                programAddress: tokenProgram,
            }),
            getInitializeMint2Instruction(
                {
                    mint: mint.address,
                    decimals,
                    mintAuthority: payer.address,
                    freezeAuthority: null,
                },
                { programAddress: tokenProgram }
            ),
        ],
        payer
    )
    return mint.address
}

/** Puts the native mint in place; LiteSVM does not ship it. */
export function createNativeMint(svm: LiteSVM): void {
    const data = new Uint8Array(
        getMintEncoder().encode({
            mintAuthority: null,
            supply: 0n,
            decimals: 9,
            isInitialized: true,
            freezeAuthority: null,
            extensions: null,
        })
    )
    svm.setAccount({
        address: NATIVE_MINT,
        lamports: lamports(
            svm.minimumBalanceForRentExemption(BigInt(data.length))
        ),
        data,
        programAddress: TOKEN_PROGRAM_ADDRESS,
        executable: false,
        space: BigInt(data.length),
    })
}

export async function associatedTokenAddress(
    mint: Address,
    owner: Address,
    tokenProgram: Address = TOKEN_PROGRAM_ADDRESS
): Promise<Address> {
    const [ata] = await findAssociatedTokenPda({ mint, owner, tokenProgram })
    return ata
}

export async function getOrCreateAssociatedTokenAccount(
    svm: LiteSVM,
    payer: KeyPairSigner,
    mint: Address,
    owner: Address,
    tokenProgram: Address = TOKEN_PROGRAM_ADDRESS
): Promise<Address> {
    const ata = await associatedTokenAddress(mint, owner, tokenProgram)
    if (svm.getAccount(ata).exists) {
        return ata
    }

    await sendTransaction(
        svm,
        [
            getCreateAssociatedTokenInstruction({
                payer,
                ata,
                owner,
                mint,
                tokenProgram,
            }),
        ],
        payer
    )
    return ata
}

export async function mintTo(
    svm: LiteSVM,
    payer: KeyPairSigner,
    mint: Address,
    destination: Address,
    amount: bigint,
    tokenProgram: Address = TOKEN_PROGRAM_ADDRESS
): Promise<void> {
    await sendTransaction(
        svm,
        [
            getMintToInstruction(
                { mint, token: destination, mintAuthority: payer, amount },
                { programAddress: tokenProgram }
            ),
        ],
        payer
    )
}

export function getTokenAmount(svm: LiteSVM, ata: Address): bigint {
    const info = svm.getAccount(ata)
    if (!info.exists || info.data.length === 0) {
        return 0n
    }
    return getTokenDecoder().decode(info.data).amount
}
