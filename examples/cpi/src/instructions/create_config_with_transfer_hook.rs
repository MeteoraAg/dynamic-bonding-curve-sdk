use anchor_lang::prelude::*;
use anchor_spl::token_interface::Mint;

use crate::dynamic_bonding_curve::{self, program::DynamicBondingCurve, types::ConfigParameters};

/// `config` is a new keypair.
#[derive(Accounts)]
pub struct CreateConfigWithTransferHook<'info> {
    #[account(mut)]
    pub config: Signer<'info>,
    /// CHECK: any address. It becomes the partner of the config.
    pub fee_claimer: UncheckedAccount<'info>,
    /// CHECK: any address. It receives the leftover base tokens of the pools.
    pub leftover_receiver: UncheckedAccount<'info>,
    pub quote_mint: Box<InterfaceAccount<'info, Mint>>,
    /// CHECK: DBC checks that it is an executable program other than itself and the token
    /// programs.
    pub transfer_hook_program: UncheckedAccount<'info>,
    #[account(mut)]
    pub payer: Signer<'info>,
    pub system_program: Program<'info, System>,
    /// CHECK: DBC checks the address.
    pub dbc_event_authority: UncheckedAccount<'info>,
    pub dbc_program: Program<'info, DynamicBondingCurve>,
}

/// Remaining accounts: the token badge of the quote mint, if DBC needs one for it.
pub fn create_config_with_transfer_hook<'info>(
    ctx: Context<'info, CreateConfigWithTransferHook<'info>>,
    config_parameters: ConfigParameters,
) -> Result<()> {
    let accounts = ctx.accounts;

    dynamic_bonding_curve::cpi::create_config_with_transfer_hook(
        CpiContext::new(
            accounts.dbc_program.key(),
            dynamic_bonding_curve::cpi::accounts::CreateConfigWithTransferHook {
                config: accounts.config.to_account_info(),
                fee_claimer: accounts.fee_claimer.to_account_info(),
                leftover_receiver: accounts.leftover_receiver.to_account_info(),
                quote_mint: accounts.quote_mint.to_account_info(),
                transfer_hook_program: accounts.transfer_hook_program.to_account_info(),
                payer: accounts.payer.to_account_info(),
                system_program: accounts.system_program.to_account_info(),
                event_authority: accounts.dbc_event_authority.to_account_info(),
                program: accounts.dbc_program.to_account_info(),
            },
        )
        .with_remaining_accounts(ctx.remaining_accounts.to_vec()),
        config_parameters,
    )
}
