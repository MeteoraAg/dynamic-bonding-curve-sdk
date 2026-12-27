use anchor_lang::prelude::*;
use anchor_spl::token_interface::{Mint, TokenAccount, TokenInterface};

use crate::dynamic_bonding_curve::{
    self, program::DynamicBondingCurve, types::TransferHookAccountsInfo,
};

#[derive(Accounts)]
pub struct ClaimTradingFee2<'info> {
    /// CHECK: DBC checks the address.
    pub pool_authority: UncheckedAccount<'info>,
    /// CHECK: DBC checks that it is the pool's config.
    pub config: UncheckedAccount<'info>,
    /// CHECK: DBC checks that it is one of its pools.
    #[account(mut)]
    pub pool: UncheckedAccount<'info>,
    #[account(mut)]
    pub token_a_account: Box<InterfaceAccount<'info, TokenAccount>>,
    #[account(mut)]
    pub token_b_account: Box<InterfaceAccount<'info, TokenAccount>>,
    #[account(mut)]
    pub base_vault: Box<InterfaceAccount<'info, TokenAccount>>,
    #[account(mut)]
    pub quote_vault: Box<InterfaceAccount<'info, TokenAccount>>,
    pub base_mint: Box<InterfaceAccount<'info, Mint>>,
    pub quote_mint: Box<InterfaceAccount<'info, Mint>>,
    pub fee_claimer: Signer<'info>,
    pub token_base_program: Interface<'info, TokenInterface>,
    pub token_quote_program: Interface<'info, TokenInterface>,
    /// CHECK: DBC checks the address.
    pub dbc_event_authority: UncheckedAccount<'info>,
    pub dbc_program: Program<'info, DynamicBondingCurve>,
}

/// Remaining accounts: the accounts of the base mint's transfer hook, for a transfer hook pool.
pub fn claim_trading_fee2<'info>(
    ctx: Context<'info, ClaimTradingFee2<'info>>,
    max_amount_a: u64,
    max_amount_b: u64,
    transfer_hook_accounts_info: TransferHookAccountsInfo,
) -> Result<()> {
    let accounts = ctx.accounts;

    dynamic_bonding_curve::cpi::claim_trading_fee2(
        CpiContext::new(
            accounts.dbc_program.key(),
            dynamic_bonding_curve::cpi::accounts::ClaimTradingFee2 {
                pool_authority: accounts.pool_authority.to_account_info(),
                config: accounts.config.to_account_info(),
                pool: accounts.pool.to_account_info(),
                token_a_account: accounts.token_a_account.to_account_info(),
                token_b_account: accounts.token_b_account.to_account_info(),
                base_vault: accounts.base_vault.to_account_info(),
                quote_vault: accounts.quote_vault.to_account_info(),
                base_mint: accounts.base_mint.to_account_info(),
                quote_mint: accounts.quote_mint.to_account_info(),
                fee_claimer: accounts.fee_claimer.to_account_info(),
                token_base_program: accounts.token_base_program.to_account_info(),
                token_quote_program: accounts.token_quote_program.to_account_info(),
                event_authority: accounts.dbc_event_authority.to_account_info(),
                program: accounts.dbc_program.to_account_info(),
            },
        )
        .with_remaining_accounts(ctx.remaining_accounts.to_vec()),
        max_amount_a,
        max_amount_b,
        transfer_hook_accounts_info,
    )
}
