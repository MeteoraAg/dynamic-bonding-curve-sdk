use anchor_lang::prelude::*;
use anchor_spl::token_interface::{Mint, TokenAccount, TokenInterface};

use crate::dynamic_bonding_curve::{self, program::DynamicBondingCurve};

#[derive(Accounts)]
pub struct PartnerWithdrawSurplus<'info> {
    /// CHECK: DBC checks the address.
    pub pool_authority: UncheckedAccount<'info>,
    /// CHECK: DBC checks that it is the pool's config.
    pub config: UncheckedAccount<'info>,
    /// CHECK: DBC checks that it is one of its pools.
    #[account(mut)]
    pub virtual_pool: UncheckedAccount<'info>,
    #[account(mut)]
    pub token_quote_account: Box<InterfaceAccount<'info, TokenAccount>>,
    #[account(mut)]
    pub quote_vault: Box<InterfaceAccount<'info, TokenAccount>>,
    pub quote_mint: Box<InterfaceAccount<'info, Mint>>,
    pub fee_claimer: Signer<'info>,
    pub token_quote_program: Interface<'info, TokenInterface>,
    /// CHECK: DBC checks the address.
    pub dbc_event_authority: UncheckedAccount<'info>,
    pub dbc_program: Program<'info, DynamicBondingCurve>,
}

pub fn partner_withdraw_surplus(ctx: Context<PartnerWithdrawSurplus>) -> Result<()> {
    let accounts = ctx.accounts;

    dynamic_bonding_curve::cpi::partner_withdraw_surplus(CpiContext::new(
        accounts.dbc_program.key(),
        dynamic_bonding_curve::cpi::accounts::PartnerWithdrawSurplus {
            pool_authority: accounts.pool_authority.to_account_info(),
            config: accounts.config.to_account_info(),
            virtual_pool: accounts.virtual_pool.to_account_info(),
            token_quote_account: accounts.token_quote_account.to_account_info(),
            quote_vault: accounts.quote_vault.to_account_info(),
            quote_mint: accounts.quote_mint.to_account_info(),
            fee_claimer: accounts.fee_claimer.to_account_info(),
            token_quote_program: accounts.token_quote_program.to_account_info(),
            event_authority: accounts.dbc_event_authority.to_account_info(),
            program: accounts.dbc_program.to_account_info(),
        },
    ))
}
