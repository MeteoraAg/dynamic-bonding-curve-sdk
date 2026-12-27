use anchor_lang::prelude::*;

use crate::dynamic_bonding_curve::{
    self, program::DynamicBondingCurve, types::CreateVirtualPoolMetadataParameters,
};

#[derive(Accounts)]
pub struct CreateVirtualPoolMetadata<'info> {
    /// CHECK: DBC checks that it is one of its pools.
    pub virtual_pool: UncheckedAccount<'info>,
    /// CHECK: DBC derives the address and creates it.
    #[account(mut)]
    pub virtual_pool_metadata: UncheckedAccount<'info>,
    pub creator: Signer<'info>,
    #[account(mut)]
    pub payer: Signer<'info>,
    pub system_program: Program<'info, System>,
    /// CHECK: DBC checks the address.
    pub dbc_event_authority: UncheckedAccount<'info>,
    pub dbc_program: Program<'info, DynamicBondingCurve>,
}

pub fn create_virtual_pool_metadata(
    ctx: Context<CreateVirtualPoolMetadata>,
    metadata: CreateVirtualPoolMetadataParameters,
) -> Result<()> {
    let accounts = ctx.accounts;

    dynamic_bonding_curve::cpi::create_virtual_pool_metadata(
        CpiContext::new(
            accounts.dbc_program.key(),
            dynamic_bonding_curve::cpi::accounts::CreateVirtualPoolMetadata {
                virtual_pool: accounts.virtual_pool.to_account_info(),
                virtual_pool_metadata: accounts.virtual_pool_metadata.to_account_info(),
                creator: accounts.creator.to_account_info(),
                payer: accounts.payer.to_account_info(),
                system_program: accounts.system_program.to_account_info(),
                event_authority: accounts.dbc_event_authority.to_account_info(),
                program: accounts.dbc_program.to_account_info(),
            },
        ),
        metadata,
    )
}
