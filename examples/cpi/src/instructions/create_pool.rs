use anchor_lang::prelude::*;
use anchor_spl::{
    token::Token,
    token_interface::{Mint, TokenInterface},
};

use crate::{
    dynamic_bonding_curve::{
        self, accounts::PoolConfig, program::DynamicBondingCurve, types::InitializePoolParameters,
    },
    TREASURY_SEED,
};

#[derive(Accounts)]
pub struct CreatePool<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,

    #[account(seeds = [TREASURY_SEED, authority.key().as_ref()], bump)]
    pub treasury: SystemAccount<'info>,

    /// Sets the curve, the fees and the quote mint of the pool.
    pub config: AccountLoader<'info, PoolConfig>,

    /// CHECK: DBC checks the address.
    pub pool_authority: UncheckedAccount<'info>,

    /// A new keypair. DBC creates the mint.
    #[account(mut)]
    pub base_mint: Signer<'info>,

    pub quote_mint: Box<InterfaceAccount<'info, Mint>>,

    /// CHECK: DBC derives the address and creates it.
    #[account(mut)]
    pub pool: UncheckedAccount<'info>,

    /// CHECK: DBC derives the address and creates it.
    #[account(mut)]
    pub base_vault: UncheckedAccount<'info>,

    /// CHECK: DBC derives the address and creates it.
    #[account(mut)]
    pub quote_vault: UncheckedAccount<'info>,

    /// CHECK: the token metadata program checks the address and creates it.
    #[account(mut)]
    pub mint_metadata: UncheckedAccount<'info>,

    /// CHECK: DBC checks the address.
    pub metadata_program: UncheckedAccount<'info>,

    pub token_quote_program: Interface<'info, TokenInterface>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,

    /// CHECK: DBC checks the address.
    pub dbc_event_authority: UncheckedAccount<'info>,
    pub dbc_program: Program<'info, DynamicBondingCurve>,
}

pub fn create_pool(
    ctx: Context<CreatePool>,
    name: String,
    symbol: String,
    uri: String,
) -> Result<()> {
    let accounts = ctx.accounts;
    let authority = accounts.authority.key();
    let treasury_seeds: &[&[u8]] = &[TREASURY_SEED, authority.as_ref(), &[ctx.bumps.treasury]];

    dynamic_bonding_curve::cpi::initialize_virtual_pool_with_spl_token(
        CpiContext::new_with_signer(
            accounts.dbc_program.key(),
            dynamic_bonding_curve::cpi::accounts::InitializeVirtualPoolWithSplToken {
                config: accounts.config.to_account_info(),
                pool_authority: accounts.pool_authority.to_account_info(),
                creator: accounts.treasury.to_account_info(),
                base_mint: accounts.base_mint.to_account_info(),
                quote_mint: accounts.quote_mint.to_account_info(),
                pool: accounts.pool.to_account_info(),
                base_vault: accounts.base_vault.to_account_info(),
                quote_vault: accounts.quote_vault.to_account_info(),
                mint_metadata: accounts.mint_metadata.to_account_info(),
                metadata_program: accounts.metadata_program.to_account_info(),
                payer: accounts.authority.to_account_info(),
                token_quote_program: accounts.token_quote_program.to_account_info(),
                token_program: accounts.token_program.to_account_info(),
                system_program: accounts.system_program.to_account_info(),
                event_authority: accounts.dbc_event_authority.to_account_info(),
                program: accounts.dbc_program.to_account_info(),
            },
            &[treasury_seeds],
        ),
        InitializePoolParameters { name, symbol, uri },
    )
}
