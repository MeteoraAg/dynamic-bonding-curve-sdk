use anchor_lang::prelude::*;
use anchor_spl::token_interface::{Mint, TokenAccount, TokenInterface};

use crate::dynamic_bonding_curve::{
    self,
    accounts::{PoolConfig, VirtualPool},
    program::DynamicBondingCurve,
    types::SwapParameters2,
};

/// `swap_mode` of `swap2`: spend `amount_0` in full and receive at least `amount_1`.
const EXACT_IN: u8 = 0;

/// To buy the base token, pass the user's quote token account as the input. To sell it, pass the
/// user's base token account as the input. DBC takes the direction from the input account's mint.
#[derive(Accounts)]
pub struct Swap<'info> {
    pub user: Signer<'info>,

    #[account(mut, token::authority = user)]
    pub input_token_account: Box<InterfaceAccount<'info, TokenAccount>>,

    #[account(mut, token::authority = user)]
    pub output_token_account: Box<InterfaceAccount<'info, TokenAccount>>,

    pub config: AccountLoader<'info, PoolConfig>,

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

pub fn swap<'info>(
    ctx: Context<'info, Swap<'info>>,
    amount_in: u64,
    minimum_amount_out: u64,
) -> Result<u64> {
    let accounts = ctx.accounts;
    let balance_before = accounts.output_token_account.amount;

    dynamic_bonding_curve::cpi::swap2(
        CpiContext::new(
            accounts.dbc_program.key(),
            dynamic_bonding_curve::cpi::accounts::Swap2 {
                pool_authority: accounts.pool_authority.to_account_info(),
                config: accounts.config.to_account_info(),
                pool: accounts.pool.to_account_info(),
                input_token_account: accounts.input_token_account.to_account_info(),
                output_token_account: accounts.output_token_account.to_account_info(),
                base_vault: accounts.base_vault.to_account_info(),
                quote_vault: accounts.quote_vault.to_account_info(),
                base_mint: accounts.base_mint.to_account_info(),
                quote_mint: accounts.quote_mint.to_account_info(),
                payer: accounts.user.to_account_info(),
                token_base_program: accounts.token_base_program.to_account_info(),
                token_quote_program: accounts.token_quote_program.to_account_info(),
                referral_token_account: None,
                event_authority: accounts.dbc_event_authority.to_account_info(),
                program: accounts.dbc_program.to_account_info(),
            },
        )
        // Some pools need the instructions sysvar here.
        .with_remaining_accounts(ctx.remaining_accounts.to_vec()),
        SwapParameters2 {
            amount_0: amount_in,
            amount_1: minimum_amount_out,
            swap_mode: EXACT_IN,
        },
    )?;

    // The account still holds the balance from before the CPI.
    accounts.output_token_account.reload()?;
    Ok(accounts.output_token_account.amount - balance_before)
}
