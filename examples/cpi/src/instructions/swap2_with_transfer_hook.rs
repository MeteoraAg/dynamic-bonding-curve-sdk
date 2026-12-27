use anchor_lang::prelude::*;
use anchor_spl::token_interface::{Mint, TokenAccount, TokenInterface};

use crate::dynamic_bonding_curve::{
    self,
    accounts::{ConfigWithTransferHook, TransferHookPool},
    program::DynamicBondingCurve,
    types::{SwapParameters2, TransferHookAccountsInfo},
};

/// DBC takes the direction from the mint of `input_token_account`: pass the quote token account
/// there to buy the base token, and the base token account to sell it.
#[derive(Accounts)]
pub struct Swap2WithTransferHook<'info> {
    /// CHECK: DBC checks the address.
    pub pool_authority: UncheckedAccount<'info>,
    pub config: AccountLoader<'info, ConfigWithTransferHook>,
    #[account(mut)]
    pub pool: AccountLoader<'info, TransferHookPool>,
    #[account(mut)]
    pub input_token_account: Box<InterfaceAccount<'info, TokenAccount>>,
    #[account(mut)]
    pub output_token_account: Box<InterfaceAccount<'info, TokenAccount>>,
    #[account(mut)]
    pub base_vault: Box<InterfaceAccount<'info, TokenAccount>>,
    #[account(mut)]
    pub quote_vault: Box<InterfaceAccount<'info, TokenAccount>>,
    #[account(mut)]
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

/// Remaining accounts: the instructions sysvar if the pool needs it, then the accounts of the
/// base mint's transfer hook, counted by `transfer_hook_accounts_info`.
pub fn swap2_with_transfer_hook<'info>(
    ctx: Context<'info, Swap2WithTransferHook<'info>>,
    params: SwapParameters2,
    transfer_hook_accounts_info: TransferHookAccountsInfo,
) -> Result<u64> {
    let accounts = ctx.accounts;
    let balance_before = accounts.output_token_account.amount;

    dynamic_bonding_curve::cpi::swap2_with_transfer_hook(
        CpiContext::new(
            accounts.dbc_program.key(),
            dynamic_bonding_curve::cpi::accounts::Swap2WithTransferHook {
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
        transfer_hook_accounts_info,
    )?;

    // The account still holds the balance from before the CPI.
    accounts.output_token_account.reload()?;
    Ok(accounts.output_token_account.amount - balance_before)
}
