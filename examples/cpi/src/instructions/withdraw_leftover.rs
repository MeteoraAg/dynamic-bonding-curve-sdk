use anchor_lang::prelude::*;
use anchor_spl::token_interface::{Mint, TokenAccount, TokenInterface};

use crate::dynamic_bonding_curve::{self, program::DynamicBondingCurve};

#[derive(Accounts)]
pub struct WithdrawLeftover<'info> {
    /// CHECK: DBC checks the address.
    pub pool_authority: UncheckedAccount<'info>,
    /// CHECK: DBC checks that it is the pool's config.
    pub config: UncheckedAccount<'info>,
    /// CHECK: DBC checks that it is one of its pools.
    #[account(mut)]
    pub virtual_pool: UncheckedAccount<'info>,
    #[account(mut)]
    pub token_base_account: Box<InterfaceAccount<'info, TokenAccount>>,
    #[account(mut)]
    pub base_vault: Box<InterfaceAccount<'info, TokenAccount>>,
    pub base_mint: Box<InterfaceAccount<'info, Mint>>,
    /// CHECK: DBC checks that it is the config's leftover receiver.
    pub leftover_receiver: UncheckedAccount<'info>,
    pub token_base_program: Interface<'info, TokenInterface>,
    /// CHECK: DBC checks the address.
    pub dbc_event_authority: UncheckedAccount<'info>,
    pub dbc_program: Program<'info, DynamicBondingCurve>,
}

pub fn withdraw_leftover(ctx: Context<WithdrawLeftover>) -> Result<()> {
    let accounts = ctx.accounts;

    dynamic_bonding_curve::cpi::withdraw_leftover(
        CpiContext::new(
            accounts.dbc_program.key(),
            dynamic_bonding_curve::cpi::accounts::WithdrawLeftover {
                pool_authority: accounts.pool_authority.to_account_info(),
                config: accounts.config.to_account_info(),
                virtual_pool: accounts.virtual_pool.to_account_info(),
                token_base_account: accounts.token_base_account.to_account_info(),
                base_vault: accounts.base_vault.to_account_info(),
                base_mint: accounts.base_mint.to_account_info(),
                leftover_receiver: accounts.leftover_receiver.to_account_info(),
                token_base_program: accounts.token_base_program.to_account_info(),
                event_authority: accounts.dbc_event_authority.to_account_info(),
                program: accounts.dbc_program.to_account_info(),
            },
        )
        // `leftover_receiver` has to sign if the base mint takes a transfer fee. The IDL does not
        // mark it as a signer, so it is repeated here to pass the signature on.
        .with_remaining_accounts(vec![accounts.leftover_receiver.to_account_info()]),
    )
}
