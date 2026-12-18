import {
    AccountRole,
    getAddressEncoder,
    getBytesEncoder,
    getNullableEncoder,
    getProgramDerivedAddress,
    getStructEncoder,
    getU128Encoder,
    getU16Encoder,
    getU32Encoder,
    getU64Decoder,
    getU64Encoder,
    getU8Encoder,
    generateKeyPairSigner,
    type Address,
    type Instruction,
    type KeyPairSigner,
} from '@solana/kit'
import {
    getCreateAccountInstruction,
    SYSTEM_PROGRAM_ADDRESS,
} from '@solana-program/system'
import {
    extension,
    getCreateAssociatedTokenIdempotentInstruction,
    getInitializeMint2Instruction,
    getInitializePermanentDelegateInstruction,
    getInitializeTransferFeeConfigInstruction,
    getMintSize,
    getMintToInstruction,
    TOKEN_2022_PROGRAM_ADDRESS,
} from '@solana-program/token-2022'
import type { LiteSVM } from 'litesvm'
import {
    ActivationType,
    CollectFeeMode,
    DAMM_V2_PROGRAM_ID,
    DammV2BaseFeeMode,
    deriveDbcEventAuthority,
    deriveDbcPoolAuthority,
    deriveTokenBadgeAddress,
    DYNAMIC_BONDING_CURVE_PROGRAM_ID,
    MAX_SQRT_PRICE,
    MIN_SQRT_PRICE,
    U64_MAX,
} from '../../src'
import { deriveDammV2EventAuthority } from '../../src/helpers'
import {
    findOperatorPda,
    getCreateOperatorAccountInstruction,
    getCreateTokenBadgeInstruction,
} from '../../src/generated/dynamic-bonding-curve'
import { sendTransaction } from './svm'
import { associatedTokenAddress, getTokenAmount } from './token'

// dynamic-bonding-curve/src/state/operator.rs
enum DbcOperatorPermission {
    ClaimProtocolFee,
    ZapProtocolFee,
    CreateTokenBadge,
    CloseTokenBadge,
}

// cp-amm/src/state/operator.rs
enum DammV2OperatorPermission {
    CreateConfigKey,
}

// cp-amm/src/state/config.rs
enum DammV2ConfigPermission {
    CreatePoolWithoutMintValidation,
}

const DAMM_V2_CREATE_OPERATOR_ACCOUNT_DISCRIMINATOR = new Uint8Array([
    221, 64, 246, 149, 240, 153, 229, 163,
])
const DAMM_V2_CREATE_CONFIG_DISCRIMINATOR = new Uint8Array([
    201, 207, 243, 114, 75, 111, 47, 189,
])

const dammV2CreateOperatorAccountEncoder = getStructEncoder([
    ['discriminator', getBytesEncoder()],
    ['permission', getU128Encoder()],
])

// BaseFeeParameters.data is 27 raw bytes holding a BorshFeeTimeScheduler.
const dammV2CreateConfigEncoder = getStructEncoder([
    ['discriminator', getBytesEncoder()],
    ['index', getU64Encoder()],
    [
        'poolFees',
        getStructEncoder([
            [
                'baseFee',
                getStructEncoder([
                    ['cliffFeeNumerator', getU64Encoder()],
                    ['numberOfPeriod', getU16Encoder()],
                    ['periodFrequency', getU64Encoder()],
                    ['reductionFactor', getU64Encoder()],
                    ['baseFeeMode', getU8Encoder()],
                ]),
            ],
            ['compoundingFeeBps', getU16Encoder()],
            ['padding', getU8Encoder()],
            [
                'dynamicFee',
                getNullableEncoder(
                    getStructEncoder([
                        ['binStep', getU16Encoder()],
                        ['binStepU128', getU128Encoder()],
                        ['filterPeriod', getU16Encoder()],
                        ['decayPeriod', getU16Encoder()],
                        ['reductionFactor', getU16Encoder()],
                        ['maxVolatilityAccumulator', getU32Encoder()],
                        ['variableFeeControl', getU32Encoder()],
                    ])
                ),
            ],
        ]),
    ],
    ['sqrtMinPrice', getU128Encoder()],
    ['sqrtMaxPrice', getU128Encoder()],
    ['vaultConfigKey', getAddressEncoder()],
    ['poolCreatorAuthority', getAddressEncoder()],
    ['activationType', getU8Encoder()],
    ['collectFeeMode', getU8Encoder()],
    ['permission', getU128Encoder()],
])

export async function createStockQuoteMint(
    svm: LiteSVM,
    payer: KeyPairSigner
): Promise<Address> {
    const mint = await generateKeyPairSigner()
    const space = getMintSize([
        extension('PermanentDelegate', { delegate: payer.address }),
    ])

    await sendTransaction(
        svm,
        [
            getCreateAccountInstruction({
                payer,
                newAccount: mint,
                lamports: svm.minimumBalanceForRentExemption(BigInt(space)),
                space,
                programAddress: TOKEN_2022_PROGRAM_ADDRESS,
            }),
            getInitializePermanentDelegateInstruction({
                mint: mint.address,
                delegate: payer.address,
            }),
            getInitializeMint2Instruction({
                mint: mint.address,
                decimals: 6,
                mintAuthority: payer.address,
                freezeAuthority: null,
            }),
        ],
        payer
    )

    return mint.address
}

export async function createTransferFeeQuoteMint(
    svm: LiteSVM,
    payer: KeyPairSigner,
    transferFeeBasisPoints: number,
    transferFeeConfigAuthority: Address | null = payer.address,
    maximumFee: bigint = U64_MAX
): Promise<Address> {
    const mint = await generateKeyPairSigner()
    const fee = {
        epoch: 0n,
        maximumFee,
        transferFeeBasisPoints,
    }
    // The authority's value does not change the mint size
    const space = getMintSize([
        extension('TransferFeeConfig', {
            transferFeeConfigAuthority: payer.address,
            withdrawWithheldAuthority: payer.address,
            withheldAmount: 0n,
            olderTransferFee: fee,
            newerTransferFee: fee,
        }),
    ])

    await sendTransaction(
        svm,
        [
            getCreateAccountInstruction({
                payer,
                newAccount: mint,
                lamports: svm.minimumBalanceForRentExemption(BigInt(space)),
                space,
                programAddress: TOKEN_2022_PROGRAM_ADDRESS,
            }),
            getInitializeTransferFeeConfigInstruction({
                mint: mint.address,
                transferFeeConfigAuthority,
                withdrawWithheldAuthority: payer.address,
                transferFeeBasisPoints,
                maximumFee,
            }),
            getInitializeMint2Instruction({
                mint: mint.address,
                decimals: 9,
                mintAuthority: payer.address,
                freezeAuthority: null,
            }),
        ],
        payer
    )

    return mint.address
}

export async function mintToken2022(
    svm: LiteSVM,
    payer: KeyPairSigner,
    mint: Address,
    destinationOwner: Address,
    amount: bigint
): Promise<void> {
    const ata = await associatedTokenAddress(
        mint,
        destinationOwner,
        TOKEN_2022_PROGRAM_ADDRESS
    )

    await sendTransaction(
        svm,
        [
            getCreateAssociatedTokenIdempotentInstruction({
                payer,
                ata,
                owner: destinationOwner,
                mint,
                tokenProgram: TOKEN_2022_PROGRAM_ADDRESS,
            }),
            getMintToInstruction(
                { mint, token: ata, mintAuthority: payer, amount },
                { programAddress: TOKEN_2022_PROGRAM_ADDRESS }
            ),
        ],
        payer
    )
}

export async function createDbcTokenBadge(
    svm: LiteSVM,
    admin: KeyPairSigner,
    operator: KeyPairSigner,
    tokenMint: Address
): Promise<Address> {
    const [[operatorPda], eventAuthority, tokenBadge] = await Promise.all([
        findOperatorPda({ whitelistedAddress: operator.address }),
        deriveDbcEventAuthority(),
        deriveTokenBadgeAddress(tokenMint),
    ])

    await sendTransaction(
        svm,
        [
            getCreateOperatorAccountInstruction({
                operator: operatorPda,
                whitelistedAddress: operator.address,
                signer: admin,
                payer: admin,
                eventAuthority,
                program: DYNAMIC_BONDING_CURVE_PROGRAM_ID,
                permission:
                    1n << BigInt(DbcOperatorPermission.CreateTokenBadge),
            }),
        ],
        admin
    )
    await sendTransaction(
        svm,
        [
            getCreateTokenBadgeInstruction({
                tokenBadge,
                tokenMint,
                operator: operatorPda,
                signer: operator,
                payer: operator,
                eventAuthority,
                program: DYNAMIC_BONDING_CURVE_PROGRAM_ID,
            }),
        ],
        operator
    )

    return tokenBadge
}

export async function createDammV2MigrationConfig(
    svm: LiteSVM,
    admin: KeyPairSigner
): Promise<Address> {
    const [[operatorPda], eventAuthority, poolCreatorAuthority] =
        await Promise.all([
            findOperatorPda(
                { whitelistedAddress: admin.address },
                { programAddress: DAMM_V2_PROGRAM_ID }
            ),
            deriveDammV2EventAuthority(),
            deriveDbcPoolAuthority(),
        ])
    const index = getU64Decoder().decode(
        getAddressEncoder().encode((await generateKeyPairSigner()).address)
    )
    const [config] = await getProgramDerivedAddress({
        programAddress: DAMM_V2_PROGRAM_ID,
        seeds: ['config', getU64Encoder().encode(index)],
    })
    const signerPayerAccounts = [
        {
            address: admin.address,
            role: AccountRole.READONLY_SIGNER,
            signer: admin,
        },
        {
            address: admin.address,
            role: AccountRole.WRITABLE_SIGNER,
            signer: admin,
        },
        { address: SYSTEM_PROGRAM_ADDRESS, role: AccountRole.READONLY },
        { address: eventAuthority, role: AccountRole.READONLY },
        { address: DAMM_V2_PROGRAM_ID, role: AccountRole.READONLY },
    ] as const
    const createOperatorAccount: Instruction = {
        programAddress: DAMM_V2_PROGRAM_ID,
        accounts: [
            { address: operatorPda, role: AccountRole.WRITABLE },
            { address: admin.address, role: AccountRole.READONLY },
            ...signerPayerAccounts,
        ],
        data: dammV2CreateOperatorAccountEncoder.encode({
            discriminator: DAMM_V2_CREATE_OPERATOR_ACCOUNT_DISCRIMINATOR,
            permission: 1n << BigInt(DammV2OperatorPermission.CreateConfigKey),
        }),
    }
    const createConfig: Instruction = {
        programAddress: DAMM_V2_PROGRAM_ID,
        accounts: [
            { address: config, role: AccountRole.WRITABLE },
            { address: operatorPda, role: AccountRole.READONLY },
            ...signerPayerAccounts,
        ],
        data: dammV2CreateConfigEncoder.encode({
            discriminator: DAMM_V2_CREATE_CONFIG_DISCRIMINATOR,
            index,
            poolFees: {
                baseFee: {
                    cliffFeeNumerator: 2_500_000n,
                    numberOfPeriod: 0,
                    periodFrequency: 0n,
                    reductionFactor: 0n,
                    baseFeeMode: DammV2BaseFeeMode.FeeTimeSchedulerLinear,
                },
                compoundingFeeBps: 0,
                padding: 0,
                dynamicFee: null,
            },
            sqrtMinPrice: MIN_SQRT_PRICE,
            sqrtMaxPrice: MAX_SQRT_PRICE,
            vaultConfigKey: SYSTEM_PROGRAM_ADDRESS,
            poolCreatorAuthority,
            activationType: ActivationType.Timestamp,
            collectFeeMode: CollectFeeMode.QuoteToken,
            permission:
                1n <<
                BigInt(DammV2ConfigPermission.CreatePoolWithoutMintValidation),
        }),
    }

    await sendTransaction(svm, [createOperatorAccount], admin)
    await sendTransaction(svm, [createConfig], admin)

    return config
}

/** The owner's Token-2022 ATA balance, 0 while the account does not exist. */
export async function getToken2022Balance(
    svm: LiteSVM,
    mint: Address,
    owner: Address
): Promise<bigint> {
    return getTokenAmount(
        svm,
        await associatedTokenAddress(mint, owner, TOKEN_2022_PROGRAM_ADDRESS)
    )
}
