use anchor_lang::prelude::*;

use crate::dynamic_bonding_curve::{self, program::DynamicBondingCurve};

#[derive(Accounts)]
pub struct TransferPoolCreator<'info> {
    /// CHECK: DBC checks that it is one of its pools.
    #[account(mut)]
    pub virtual_pool: UncheckedAccount<'info>,
    /// CHECK: DBC checks that it is the pool's config.
    pub config: UncheckedAccount<'info>,
    pub creator: Signer<'info>,
    /// CHECK: any address other than the creator. It becomes the creator of the pool.
    pub new_creator: UncheckedAccount<'info>,
    /// CHECK: DBC checks the address.
    pub dbc_event_authority: UncheckedAccount<'info>,
    pub dbc_program: Program<'info, DynamicBondingCurve>,
}

/// Remaining accounts: the migration metadata of a pool that migrated to DAMM v1.
pub fn transfer_pool_creator<'info>(ctx: Context<'info, TransferPoolCreator<'info>>) -> Result<()> {
    let accounts = ctx.accounts;

    dynamic_bonding_curve::cpi::transfer_pool_creator(
        CpiContext::new(
            accounts.dbc_program.key(),
            dynamic_bonding_curve::cpi::accounts::TransferPoolCreator {
                virtual_pool: accounts.virtual_pool.to_account_info(),
                config: accounts.config.to_account_info(),
                creator: accounts.creator.to_account_info(),
                new_creator: accounts.new_creator.to_account_info(),
                event_authority: accounts.dbc_event_authority.to_account_info(),
                program: accounts.dbc_program.to_account_info(),
            },
        )
        .with_remaining_accounts(ctx.remaining_accounts.to_vec()),
    )
}
