use anchor_lang::prelude::*;
use anchor_spl::token_interface::{Mint, TokenAccount, TokenInterface};

use crate::dynamic_bonding_curve::{self, program::DynamicBondingCurve};

/// The position NFT mints are new keypairs.
#[derive(Accounts)]
pub struct MigrationDammV2<'info> {
    /// CHECK: DBC checks that it is one of its pools.
    #[account(mut)]
    pub virtual_pool: UncheckedAccount<'info>,
    /// CHECK: DBC does not read it.
    pub migration_metadata: UncheckedAccount<'info>,
    /// CHECK: DBC checks that it is the pool's config.
    pub config: UncheckedAccount<'info>,
    /// CHECK: DBC checks the address.
    #[account(mut)]
    pub pool_authority: UncheckedAccount<'info>,
    /// CHECK: DAMM v2 derives the address and creates it.
    #[account(mut)]
    pub pool: UncheckedAccount<'info>,
    #[account(mut)]
    pub first_position_nft_mint: Signer<'info>,
    /// CHECK: DAMM v2 derives the address and creates it.
    #[account(mut)]
    pub first_position_nft_account: UncheckedAccount<'info>,
    /// CHECK: DAMM v2 derives the address and creates it.
    #[account(mut)]
    pub first_position: UncheckedAccount<'info>,
    #[account(mut)]
    pub second_position_nft_mint: Option<Signer<'info>>,
    /// CHECK: DAMM v2 derives the address and creates it.
    #[account(mut)]
    pub second_position_nft_account: Option<UncheckedAccount<'info>>,
    /// CHECK: DAMM v2 derives the address and creates it.
    #[account(mut)]
    pub second_position: Option<UncheckedAccount<'info>>,
    /// CHECK: DAMM v2 checks the address.
    pub damm_pool_authority: UncheckedAccount<'info>,
    /// CHECK: DBC checks the address.
    pub amm_program: UncheckedAccount<'info>,
    #[account(mut)]
    pub base_mint: Box<InterfaceAccount<'info, Mint>>,
    #[account(mut)]
    pub quote_mint: Box<InterfaceAccount<'info, Mint>>,
    /// CHECK: DAMM v2 derives the address and creates it.
    #[account(mut)]
    pub token_a_vault: UncheckedAccount<'info>,
    /// CHECK: DAMM v2 derives the address and creates it.
    #[account(mut)]
    pub token_b_vault: UncheckedAccount<'info>,
    #[account(mut)]
    pub base_vault: Box<InterfaceAccount<'info, TokenAccount>>,
    #[account(mut)]
    pub quote_vault: Box<InterfaceAccount<'info, TokenAccount>>,
    #[account(mut)]
    pub payer: Signer<'info>,
    pub token_base_program: Interface<'info, TokenInterface>,
    pub token_quote_program: Interface<'info, TokenInterface>,
    pub token_2022_program: Interface<'info, TokenInterface>,
    /// CHECK: DAMM v2 checks the address.
    pub damm_event_authority: UncheckedAccount<'info>,
    pub system_program: Program<'info, System>,
    pub dbc_program: Program<'info, DynamicBondingCurve>,
}

/// Remaining accounts: the DAMM v2 config for the migration fee option of the pool's config.
pub fn migration_damm_v2<'info>(ctx: Context<'info, MigrationDammV2<'info>>) -> Result<()> {
    let accounts = ctx.accounts;

    dynamic_bonding_curve::cpi::migration_damm_v2(
        CpiContext::new(
            accounts.dbc_program.key(),
            dynamic_bonding_curve::cpi::accounts::MigrationDammV2 {
                virtual_pool: accounts.virtual_pool.to_account_info(),
                migration_metadata: accounts.migration_metadata.to_account_info(),
                config: accounts.config.to_account_info(),
                pool_authority: accounts.pool_authority.to_account_info(),
                pool: accounts.pool.to_account_info(),
                first_position_nft_mint: accounts.first_position_nft_mint.to_account_info(),
                first_position_nft_account: accounts.first_position_nft_account.to_account_info(),
                first_position: accounts.first_position.to_account_info(),
                second_position_nft_mint: accounts
                    .second_position_nft_mint
                    .as_ref()
                    .map(|account| account.to_account_info()),
                second_position_nft_account: accounts
                    .second_position_nft_account
                    .as_ref()
                    .map(|account| account.to_account_info()),
                second_position: accounts
                    .second_position
                    .as_ref()
                    .map(|account| account.to_account_info()),
                damm_pool_authority: accounts.damm_pool_authority.to_account_info(),
                amm_program: accounts.amm_program.to_account_info(),
                base_mint: accounts.base_mint.to_account_info(),
                quote_mint: accounts.quote_mint.to_account_info(),
                token_a_vault: accounts.token_a_vault.to_account_info(),
                token_b_vault: accounts.token_b_vault.to_account_info(),
                base_vault: accounts.base_vault.to_account_info(),
                quote_vault: accounts.quote_vault.to_account_info(),
                payer: accounts.payer.to_account_info(),
                token_base_program: accounts.token_base_program.to_account_info(),
                token_quote_program: accounts.token_quote_program.to_account_info(),
                token_2022_program: accounts.token_2022_program.to_account_info(),
                damm_event_authority: accounts.damm_event_authority.to_account_info(),
                system_program: accounts.system_program.to_account_info(),
            },
        )
        .with_remaining_accounts(ctx.remaining_accounts.to_vec()),
    )
}
