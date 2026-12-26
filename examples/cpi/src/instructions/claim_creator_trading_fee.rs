use anchor_lang::prelude::*;
use anchor_spl::token_interface::{Mint, TokenAccount, TokenInterface};

use crate::{
    dynamic_bonding_curve::{self, accounts::VirtualPool, program::DynamicBondingCurve},
    TREASURY_SEED,
};

#[derive(Accounts)]
pub struct ClaimCreatorTradingFee<'info> {
    pub authority: Signer<'info>,

    #[account(seeds = [TREASURY_SEED, authority.key().as_ref()], bump)]
    pub treasury: SystemAccount<'info>,

    // DBC pays fees to any account it is given, so the owner is checked here.
    #[account(mut, token::authority = treasury)]
    pub treasury_base_account: Box<InterfaceAccount<'info, TokenAccount>>,

    #[account(mut, token::authority = treasury)]
    pub treasury_quote_account: Box<InterfaceAccount<'info, TokenAccount>>,

    #[account(mut)]
    pub pool: AccountLoader<'info, VirtualPool>,

    /// CHECK: DBC checks the address.
    pub pool_authority: UncheckedAccount<'info>,

    /// CHECK: DBC checks that it belongs to the pool.
    #[account(mut)]
    pub base_vault: UncheckedAccount<'info>,

    /// CHECK: DBC checks that it belongs to the pool.
    #[account(mut)]
    pub quote_vault: UncheckedAccount<'info>,

    pub base_mint: Box<InterfaceAccount<'info, Mint>>,
    pub quote_mint: Box<InterfaceAccount<'info, Mint>>,
    pub token_base_program: Interface<'info, TokenInterface>,
    pub token_quote_program: Interface<'info, TokenInterface>,

    /// CHECK: DBC checks the address.
    pub dbc_event_authority: UncheckedAccount<'info>,
    pub dbc_program: Program<'info, DynamicBondingCurve>,
}

pub fn claim_creator_trading_fee(
    ctx: Context<ClaimCreatorTradingFee>,
    max_base_amount: u64,
    max_quote_amount: u64,
) -> Result<()> {
    let accounts = ctx.accounts;
    let authority = accounts.authority.key();
    let treasury_seeds: &[&[u8]] = &[TREASURY_SEED, authority.as_ref(), &[ctx.bumps.treasury]];

    // DBC checks that the signer is the pool's creator.
    dynamic_bonding_curve::cpi::claim_creator_trading_fee(
        CpiContext::new_with_signer(
            accounts.dbc_program.key(),
            dynamic_bonding_curve::cpi::accounts::ClaimCreatorTradingFee {
                pool_authority: accounts.pool_authority.to_account_info(),
                pool: accounts.pool.to_account_info(),
                token_a_account: accounts.treasury_base_account.to_account_info(),
                token_b_account: accounts.treasury_quote_account.to_account_info(),
                base_vault: accounts.base_vault.to_account_info(),
                quote_vault: accounts.quote_vault.to_account_info(),
                base_mint: accounts.base_mint.to_account_info(),
                quote_mint: accounts.quote_mint.to_account_info(),
                creator: accounts.treasury.to_account_info(),
                token_base_program: accounts.token_base_program.to_account_info(),
                token_quote_program: accounts.token_quote_program.to_account_info(),
                event_authority: accounts.dbc_event_authority.to_account_info(),
                program: accounts.dbc_program.to_account_info(),
            },
            &[treasury_seeds],
        ),
        max_base_amount,
        max_quote_amount,
    )
}
