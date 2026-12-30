//! PDA derivations matching the program's seeds.
use anchor_lang::solana_program::pubkey::Pubkey;
use std::cmp::{max, min};

use crate::constants::*;
use crate::dynamic_bonding_curve;

const METADATA_PROGRAM_ID: Pubkey =
    anchor_lang::pubkey!("metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s");

fn derive(seeds: &[&[u8]]) -> Pubkey {
    Pubkey::find_program_address(seeds, &dynamic_bonding_curve::ID).0
}

pub fn derive_event_authority() -> Pubkey {
    derive(&[EVENT_AUTHORITY_PREFIX])
}

/// `["pool", config, max(base, quote), min(base, quote)]`
pub fn derive_pool(config: Pubkey, base_mint: Pubkey, quote_mint: Pubkey) -> Pubkey {
    derive(&[
        POOL_PREFIX,
        config.as_ref(),
        max(base_mint, quote_mint).as_ref(),
        min(base_mint, quote_mint).as_ref(),
    ])
}

pub fn derive_token_vault(mint: Pubkey, pool: Pubkey) -> Pubkey {
    derive(&[TOKEN_VAULT_PREFIX, mint.as_ref(), pool.as_ref()])
}

/// The Metaplex metadata account of a mint.
pub fn derive_mint_metadata(mint: Pubkey) -> Pubkey {
    Pubkey::find_program_address(
        &[b"metadata", METADATA_PROGRAM_ID.as_ref(), mint.as_ref()],
        &METADATA_PROGRAM_ID,
    )
    .0
}

pub fn derive_partner_metadata(fee_claimer: Pubkey) -> Pubkey {
    derive(&[PARTNER_METADATA_PREFIX, fee_claimer.as_ref()])
}

pub fn derive_virtual_pool_metadata(pool: Pubkey) -> Pubkey {
    derive(&[VIRTUAL_POOL_METADATA_PREFIX, pool.as_ref()])
}

/// The base key of a pool's locker escrow.
pub fn derive_base_locker(pool: Pubkey) -> Pubkey {
    derive(&[BASE_LOCKER_PREFIX, pool.as_ref()])
}

pub fn derive_damm_v1_migration_metadata(pool: Pubkey) -> Pubkey {
    derive(&[METEORA_METADATA_PREFIX, pool.as_ref()])
}

pub fn derive_damm_v2_migration_metadata(pool: Pubkey) -> Pubkey {
    derive(&[DAMM_V2_METADATA_PREFIX, pool.as_ref()])
}

/// The token badge of a quote mint, passed when creating a config or pool with
/// a mint that needs one.
pub fn derive_token_badge(token_mint: Pubkey) -> Pubkey {
    derive(&[TOKEN_BADGE_PREFIX, token_mint.as_ref()])
}
