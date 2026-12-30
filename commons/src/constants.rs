//! The program's constants. The IDL does not list them.
use anchor_lang::derive_program_address;
use anchor_lang::prelude::*;

pub const MIN_SQRT_PRICE: u128 = 4295048016;
pub const MAX_SQRT_PRICE: u128 = 79226673521066979257578248091;
pub const ONE_Q64: u128 = 1 << 64;

/// Curve points a new config can set.
pub const MAX_CURVE_POINT: usize = 16;
/// Length of the curve array of a config.
pub const MAX_CURVE_POINT_CONFIG: usize = 20;

pub const FEE_DENOMINATOR: u64 = 1_000_000_000;
pub const MAX_BASIS_POINT: u64 = 10_000;
pub const MAX_FEE_BPS: u64 = 9900;
pub const MAX_FEE_NUMERATOR: u64 = 990_000_000;
pub const MIN_FEE_BPS: u64 = 25;
pub const MIN_FEE_NUMERATOR: u64 = 2_500_000;
pub const PROTOCOL_FEE_PERCENT: u8 = 20;
/// The referral's share of the protocol fee.
pub const HOST_FEE_PERCENT: u8 = 20;
pub const MAX_BASE_TRANSFER_FEE_BPS: u16 = 1000;

pub mod seeds {
    pub const CONFIG_PREFIX: &[u8] = b"config";
    pub const POOL_PREFIX: &[u8] = b"pool";
    pub const TOKEN_VAULT_PREFIX: &[u8] = b"token_vault";
    pub const POOL_AUTHORITY_PREFIX: &[u8] = b"pool_authority";
    pub const TOKEN_BADGE_PREFIX: &[u8] = b"token_badge";
    pub const METEORA_METADATA_PREFIX: &[u8] = b"meteora";
    pub const DAMM_V2_METADATA_PREFIX: &[u8] = b"damm_v2";
    pub const PARTNER_METADATA_PREFIX: &[u8] = b"partner_metadata";
    pub const VIRTUAL_POOL_METADATA_PREFIX: &[u8] = b"virtual_pool_metadata";
    pub const BASE_LOCKER_PREFIX: &[u8] = b"base_locker";
    pub const EVENT_AUTHORITY_PREFIX: &[u8] = b"__event_authority";
}
pub use seeds::*;

pub mod pool_authority {
    use super::*;

    const POOL_AUTHORITY_AND_BUMP: ([u8; 32], u8) = derive_program_address(
        &[POOL_AUTHORITY_PREFIX],
        &crate::dynamic_bonding_curve::ID_CONST.to_bytes(),
    );

    pub const ID: Pubkey = Pubkey::new_from_array(POOL_AUTHORITY_AND_BUMP.0);
    pub const BUMP: u8 = POOL_AUTHORITY_AND_BUMP.1;
}
