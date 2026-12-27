use anchor_lang::prelude::*;
use anchor_spl::token_interface::{Mint, TokenAccount, TokenInterface};

use crate::dynamic_bonding_curve::{
    self,
    accounts::{PoolConfig, VirtualPool},
    program::DynamicBondingCurve,
    types::SwapParameters2,
};

/// DBC takes the direction from the mint of `input_token_account`: pass the quote token account
/// there to buy the base token, and the base token account to sell it.
#[derive(Accounts)]
pub struct Swap2<'info> {
    /// CHECK: DBC checks the address.
    pub pool_authority: UncheckedAccount<'info>,
    pub config: AccountLoader<'info, PoolConfig>,
    #[account(mut)]
    pub pool: AccountLoader<'info, VirtualPool>,
    #[account(mut)]
    pub input_token_account: Box<InterfaceAccount<'info, TokenAccount>>,
    #[account(mut)]
    pub output_token_account: Box<InterfaceAccount<'info, TokenAccount>>,
    #[account(mut)]
    pub base_vault: Box<InterfaceAccount<'info, TokenAccount>>,
    #[account(mut)]
    pub quote_vault: Box<InterfaceAccount<'info, TokenAccount>>,
    pub base_mint: Box<InterfaceAccount<'info, Mint>>,
    pub quote_mint: Box<InterfaceAccount<'info, Mint>>,
    pub payer: Signer<'info>,
    pub token_base_program: Interface<'info, TokenInterface>,
    pub token_quote_program: Interface<'info, TokenInterface>,
    #[account(mut, dup)]
    pub referral_token_account: Option<Box<InterfaceAccount<'info, TokenAccount>>>,
    /// CHECK: DBC checks the address.
    pub dbc_event_authority: UncheckedAccount<'info>,
    pub dbc_program: Program<'info, DynamicBondingCurve>,
}

/// Remaining accounts: the instructions sysvar, which some pools need.
pub fn swap2<'info>(ctx: Context<'info, Swap2<'info>>, params: SwapParameters2) -> Result<u64> {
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
                payer: accounts.payer.to_account_info(),
                token_base_program: accounts.token_base_program.to_account_info(),
                token_quote_program: accounts.token_quote_program.to_account_info(),
                referral_token_account: accounts
                    .referral_token_account
                    .as_ref()
                    .map(|account| account.to_account_info()),
                event_authority: accounts.dbc_event_authority.to_account_info(),
                program: accounts.dbc_program.to_account_info(),
            },
        )
        .with_remaining_accounts(ctx.remaining_accounts.to_vec()),
        params,
    )?;

    // The account still holds the balance from before the CPI.
    accounts.output_token_account.reload()?;
    Ok(accounts.output_token_account.amount - balance_before)
}
