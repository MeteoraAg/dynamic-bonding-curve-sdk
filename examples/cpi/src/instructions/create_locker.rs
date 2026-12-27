use anchor_lang::prelude::*;
use anchor_spl::token_interface::{Mint, TokenAccount, TokenInterface};

use crate::dynamic_bonding_curve::{self, program::DynamicBondingCurve};

#[derive(Accounts)]
pub struct CreateLocker<'info> {
    /// CHECK: DBC checks that it is one of its pools.
    #[account(mut)]
    pub virtual_pool: UncheckedAccount<'info>,
    /// CHECK: DBC checks that it is the pool's config.
    pub config: UncheckedAccount<'info>,
    /// CHECK: DBC checks the address.
    #[account(mut)]
    pub pool_authority: UncheckedAccount<'info>,
    #[account(mut)]
    pub base_vault: Box<InterfaceAccount<'info, TokenAccount>>,
    #[account(mut)]
    pub base_mint: Box<InterfaceAccount<'info, Mint>>,
    /// CHECK: DBC derives the address and signs for it.
    #[account(mut)]
    pub base: UncheckedAccount<'info>,
    /// CHECK: DBC checks that it is the pool's creator.
    pub creator: UncheckedAccount<'info>,
    /// CHECK: the locker program derives the address and creates it.
    #[account(mut)]
    pub escrow: UncheckedAccount<'info>,
    /// CHECK: the locker program checks it. It is the escrow's associated token account, which the
    /// caller creates first.
    #[account(mut)]
    pub escrow_token: UncheckedAccount<'info>,
    #[account(mut)]
    pub payer: Signer<'info>,
    pub token_program: Interface<'info, TokenInterface>,
    /// CHECK: DBC checks the address.
    pub locker_program: UncheckedAccount<'info>,
    /// CHECK: the locker program checks the address.
    pub locker_event_authority: UncheckedAccount<'info>,
    pub system_program: Program<'info, System>,
    pub dbc_program: Program<'info, DynamicBondingCurve>,
}

pub fn create_locker(ctx: Context<CreateLocker>) -> Result<()> {
    let accounts = ctx.accounts;

    dynamic_bonding_curve::cpi::create_locker(CpiContext::new(
        accounts.dbc_program.key(),
        dynamic_bonding_curve::cpi::accounts::CreateLocker {
            virtual_pool: accounts.virtual_pool.to_account_info(),
            config: accounts.config.to_account_info(),
            pool_authority: accounts.pool_authority.to_account_info(),
            base_vault: accounts.base_vault.to_account_info(),
            base_mint: accounts.base_mint.to_account_info(),
            base: accounts.base.to_account_info(),
            creator: accounts.creator.to_account_info(),
            escrow: accounts.escrow.to_account_info(),
            escrow_token: accounts.escrow_token.to_account_info(),
            payer: accounts.payer.to_account_info(),
            token_program: accounts.token_program.to_account_info(),
            locker_program: accounts.locker_program.to_account_info(),
            locker_event_authority: accounts.locker_event_authority.to_account_info(),
            system_program: accounts.system_program.to_account_info(),
        },
    ))
}
