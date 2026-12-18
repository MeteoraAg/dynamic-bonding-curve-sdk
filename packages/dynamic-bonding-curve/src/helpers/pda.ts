import {
    AccountRole,
    getAddressEncoder,
    getProgramDerivedAddress,
    type AccountMeta,
    type Address,
    type ReadonlyUint8Array,
} from '@solana/kit'
import {
    BASE_ADDRESS,
    DAMM_V1_PROGRAM_ID,
    DAMM_V2_PROGRAM_ID,
    LOCKER_PROGRAM_ID,
    METAPLEX_PROGRAM_ID,
    VAULT_PROGRAM_ID,
    DYNAMIC_BONDING_CURVE_PROGRAM_ID,
} from '../constants'

const addressEncoder = getAddressEncoder()

// pool seeds order the two mints by bytes, larger first
function orderMints(
    key1: Address,
    key2: Address
): [ReadonlyUint8Array, ReadonlyUint8Array] {
    const bytes1 = addressEncoder.encode(key1)
    const bytes2 = addressEncoder.encode(key2)
    for (let i = 0; i < bytes1.length; i++) {
        if (bytes1[i] !== bytes2[i]) {
            return bytes1[i] > bytes2[i] ? [bytes1, bytes2] : [bytes2, bytes1]
        }
    }
    return [bytes2, bytes1]
}

const SEED = Object.freeze({
    POOL_AUTHORITY: 'pool_authority',
    EVENT_AUTHORITY: '__event_authority',
    POOL: 'pool',
    TOKEN_VAULT: 'token_vault',
    METADATA: 'metadata',
    PARTNER_METADATA: 'partner_metadata',
    DAMM_V1_MIGRATION_METADATA: 'meteora',
    DAMM_V2_MIGRATION_METADATA: 'damm_v2',
    LP_MINT: 'lp_mint',
    FEE: 'fee',
    POSITION: 'position',
    POSITION_NFT_ACCOUNT: 'position_nft_account',
    LOCK_ESCROW: 'lock_escrow',
    VIRTUAL_POOL_METADATA: 'virtual_pool_metadata',
    ESCROW: 'escrow',
    BASE_LOCKER: 'base_locker',
    VAULT: 'vault',
    TOKEN_BADGE: 'token_badge',
})

async function pda(
    seeds: (string | ReadonlyUint8Array)[],
    programAddress: Address
): Promise<Address> {
    return (await getProgramDerivedAddress({ programAddress, seeds }))[0]
}

export async function deriveDbcEventAuthority(): Promise<Address> {
    return pda([SEED.EVENT_AUTHORITY], DYNAMIC_BONDING_CURVE_PROGRAM_ID)
}

export async function deriveDammV2EventAuthority(): Promise<Address> {
    return pda([SEED.EVENT_AUTHORITY], DAMM_V2_PROGRAM_ID)
}

export async function deriveLockerEventAuthority(): Promise<Address> {
    return pda([SEED.EVENT_AUTHORITY], LOCKER_PROGRAM_ID)
}

export async function deriveDbcPoolAuthority(): Promise<Address> {
    return pda([SEED.POOL_AUTHORITY], DYNAMIC_BONDING_CURVE_PROGRAM_ID)
}

export async function deriveDammV2PoolAuthority(): Promise<Address> {
    return pda([SEED.POOL_AUTHORITY], DAMM_V2_PROGRAM_ID)
}

/** Seeds: "pool", config, then the two mints ordered larger first. */
export async function deriveDbcPoolAddress(
    quoteMint: Address,
    baseMint: Address,
    config: Address
): Promise<Address> {
    return pda(
        [
            SEED.POOL,
            addressEncoder.encode(config),
            ...orderMints(quoteMint, baseMint),
        ],
        DYNAMIC_BONDING_CURVE_PROGRAM_ID
    )
}

export async function deriveDammV1PoolAddress(
    config: Address,
    tokenAMint: Address,
    tokenBMint: Address
): Promise<Address> {
    return pda(
        [...orderMints(tokenAMint, tokenBMint), addressEncoder.encode(config)],
        DAMM_V1_PROGRAM_ID
    )
}

export async function deriveDammV2PoolAddress(
    config: Address,
    tokenAMint: Address,
    tokenBMint: Address
): Promise<Address> {
    return pda(
        [
            SEED.POOL,
            addressEncoder.encode(config),
            ...orderMints(tokenAMint, tokenBMint),
        ],
        DAMM_V2_PROGRAM_ID
    )
}

/** The Metaplex metadata account of a mint. */
export async function deriveMintMetadata(mint: Address): Promise<Address> {
    return pda(
        [
            SEED.METADATA,
            addressEncoder.encode(METAPLEX_PROGRAM_ID),
            addressEncoder.encode(mint),
        ],
        METAPLEX_PROGRAM_ID
    )
}

export async function derivePartnerMetadata(
    feeClaimer: Address
): Promise<Address> {
    return pda(
        [SEED.PARTNER_METADATA, addressEncoder.encode(feeClaimer)],
        DYNAMIC_BONDING_CURVE_PROGRAM_ID
    )
}

export async function deriveDbcPoolMetadata(pool: Address): Promise<Address> {
    return pda(
        [SEED.VIRTUAL_POOL_METADATA, addressEncoder.encode(pool)],
        DYNAMIC_BONDING_CURVE_PROGRAM_ID
    )
}

export async function deriveDammV1MigrationMetadataAddress(
    virtualPool: Address
): Promise<Address> {
    return pda(
        [SEED.DAMM_V1_MIGRATION_METADATA, addressEncoder.encode(virtualPool)],
        DYNAMIC_BONDING_CURVE_PROGRAM_ID
    )
}

export async function deriveDammV2MigrationMetadataAddress(
    virtualPool: Address
): Promise<Address> {
    return pda(
        [SEED.DAMM_V2_MIGRATION_METADATA, addressEncoder.encode(virtualPool)],
        DYNAMIC_BONDING_CURVE_PROGRAM_ID
    )
}

export async function deriveDbcTokenVaultAddress(
    pool: Address,
    mint: Address
): Promise<Address> {
    return pda(
        [
            SEED.TOKEN_VAULT,
            addressEncoder.encode(mint),
            addressEncoder.encode(pool),
        ],
        DYNAMIC_BONDING_CURVE_PROGRAM_ID
    )
}

/** The DAMM v1 pool's LP account in a dynamic vault. */
export async function deriveDammV1VaultLPAddress(
    vault: Address,
    pool: Address
): Promise<Address> {
    return pda(
        [addressEncoder.encode(vault), addressEncoder.encode(pool)],
        DAMM_V1_PROGRAM_ID
    )
}

export async function deriveDammV2TokenVaultAddress(
    pool: Address,
    mint: Address
): Promise<Address> {
    return pda(
        [
            SEED.TOKEN_VAULT,
            addressEncoder.encode(mint),
            addressEncoder.encode(pool),
        ],
        DAMM_V2_PROGRAM_ID
    )
}

/** The dynamic vault of a mint and its token vault and LP mint. */
export const deriveVaultPdas = async (
    tokenMint: Address
): Promise<{
    vaultPda: Address
    tokenVaultPda: Address
    lpMintPda: Address
}> => {
    const vaultPda = await pda(
        [
            SEED.VAULT,
            addressEncoder.encode(tokenMint),
            addressEncoder.encode(BASE_ADDRESS),
        ],
        VAULT_PROGRAM_ID
    )
    return {
        vaultPda,
        tokenVaultPda: await pda(
            [SEED.TOKEN_VAULT, addressEncoder.encode(vaultPda)],
            VAULT_PROGRAM_ID
        ),
        lpMintPda: await pda(
            [SEED.LP_MINT, addressEncoder.encode(vaultPda)],
            VAULT_PROGRAM_ID
        ),
    }
}

export async function deriveDammV1LpMintAddress(
    pool: Address
): Promise<Address> {
    return pda([SEED.LP_MINT, addressEncoder.encode(pool)], DAMM_V1_PROGRAM_ID)
}

export async function derivePositionAddress(
    positionNft: Address
): Promise<Address> {
    return pda(
        [SEED.POSITION, addressEncoder.encode(positionNft)],
        DAMM_V2_PROGRAM_ID
    )
}

export async function derivePositionNftAccount(
    positionNftMint: Address
): Promise<Address> {
    return pda(
        [SEED.POSITION_NFT_ACCOUNT, addressEncoder.encode(positionNftMint)],
        DAMM_V2_PROGRAM_ID
    )
}

export async function deriveDammV1LockEscrowAddress(
    dammPool: Address,
    owner: Address
): Promise<Address> {
    return pda(
        [
            SEED.LOCK_ESCROW,
            addressEncoder.encode(dammPool),
            addressEncoder.encode(owner),
        ],
        DAMM_V1_PROGRAM_ID
    )
}

/** The locker escrow for a base key, see deriveBaseKeyForLocker. */
export async function deriveLockerEscrowAddress(
    base: Address
): Promise<Address> {
    return pda([SEED.ESCROW, addressEncoder.encode(base)], LOCKER_PROGRAM_ID)
}

export async function deriveDammV1ProtocolFeeAddress(
    mint: Address,
    pool: Address
): Promise<Address> {
    return pda(
        [SEED.FEE, addressEncoder.encode(mint), addressEncoder.encode(pool)],
        DAMM_V1_PROGRAM_ID
    )
}

/** The base key the program uses for a pool's locker escrow. */
export async function deriveBaseKeyForLocker(
    virtualPool: Address
): Promise<Address> {
    return pda(
        [SEED.BASE_LOCKER, addressEncoder.encode(virtualPool)],
        DYNAMIC_BONDING_CURVE_PROGRAM_ID
    )
}

/**
 * The DBC token badge of a mint. Passed as remaining account 0 when creating
 * a config or pool whose quote mint is not permissionless-supported.
 */
export async function deriveTokenBadgeAddress(
    tokenMint: Address
): Promise<Address> {
    return pda(
        [SEED.TOKEN_BADGE, addressEncoder.encode(tokenMint)],
        DYNAMIC_BONDING_CURVE_PROGRAM_ID
    )
}

/** Remaining accounts for the optional DBC token badge (index 0). */
export function getTokenBadgeRemainingAccounts(
    tokenBadge?: Address
): AccountMeta[] {
    return tokenBadge
        ? [{ address: tokenBadge, role: AccountRole.READONLY }]
        : []
}
