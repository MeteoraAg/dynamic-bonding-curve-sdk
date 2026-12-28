use anchor_lang::prelude::*;
use anchor_spl::{
    token_2022::Token2022,
    token_interface::{Mint, TokenInterface},
};

use crate::dynamic_bonding_curve::{
    self, accounts::ConfigWithTransferHook, program::DynamicBondingCurve,
    types::InitializePoolParameters,
};

/// `base_mint` is a new keypair. DBC creates the mint.
#[derive(Accounts)]
pub struct InitializeVirtualPoolWithToken2022TransferHook<'info> {
    pub config: AccountLoader<'info, ConfigWithTransferHook>,
    /// CHECK: DBC checks the address.
    pub pool_authority: UncheckedAccount<'info>,
    pub creator: Signer<'info>,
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
    /// CHECK: DBC checks that it is the config's transfer hook program.
    pub transfer_hook_program: UncheckedAccount<'info>,
    #[account(mut)]
    pub payer: Signer<'info>,
    pub token_quote_program: Interface<'info, TokenInterface>,
    pub token_program: Program<'info, Token2022>,
    pub system_program: Program<'info, System>,
    /// CHECK: DBC checks the address.
    pub dbc_event_authority: UncheckedAccount<'info>,
    pub dbc_program: Program<'info, DynamicBondingCurve>,
}

/// Remaining accounts: the token badge of the quote mint, if DBC needs one for it.
pub fn initialize_virtual_pool_with_token2022_transfer_hook<'info>(
    ctx: Context<'info, InitializeVirtualPoolWithToken2022TransferHook<'info>>,
    params: InitializePoolParameters,
) -> Result<()> {
    let accounts = ctx.accounts;

    dynamic_bonding_curve::cpi::initialize_virtual_pool_with_token2022_transfer_hook(
        CpiContext::new(
            accounts.dbc_program.key(),
            dynamic_bonding_curve::cpi::accounts::InitializeVirtualPoolWithToken2022TransferHook {
                config: accounts.config.to_account_info(),
                pool_authority: accounts.pool_authority.to_account_info(),
                creator: accounts.creator.to_account_info(),
                base_mint: accounts.base_mint.to_account_info(),
                quote_mint: accounts.quote_mint.to_account_info(),
                pool: accounts.pool.to_account_info(),
                base_vault: accounts.base_vault.to_account_info(),
                quote_vault: accounts.quote_vault.to_account_info(),
                transfer_hook_program: accounts.transfer_hook_program.to_account_info(),
                payer: accounts.payer.to_account_info(),
                token_quote_program: accounts.token_quote_program.to_account_info(),
                token_program: accounts.token_program.to_account_info(),
                system_program: accounts.system_program.to_account_info(),
                event_authority: accounts.dbc_event_authority.to_account_info(),
                program: accounts.dbc_program.to_account_info(),
            },
        )
        .with_remaining_accounts(ctx.remaining_accounts.to_vec()),
        params,
    )
}
