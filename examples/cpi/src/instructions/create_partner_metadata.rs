use anchor_lang::prelude::*;

use crate::dynamic_bonding_curve::{
    self, program::DynamicBondingCurve, types::CreatePartnerMetadataParameters,
};

#[derive(Accounts)]
pub struct CreatePartnerMetadata<'info> {
    /// CHECK: DBC derives the address and creates it.
    #[account(mut)]
    pub partner_metadata: UncheckedAccount<'info>,
    #[account(mut)]
    pub payer: Signer<'info>,
    pub fee_claimer: Signer<'info>,
    pub system_program: Program<'info, System>,
    /// CHECK: DBC checks the address.
    pub dbc_event_authority: UncheckedAccount<'info>,
    pub dbc_program: Program<'info, DynamicBondingCurve>,
}

pub fn create_partner_metadata(
    ctx: Context<CreatePartnerMetadata>,
    metadata: CreatePartnerMetadataParameters,
) -> Result<()> {
    let accounts = ctx.accounts;

    dynamic_bonding_curve::cpi::create_partner_metadata(
        CpiContext::new(
            accounts.dbc_program.key(),
            dynamic_bonding_curve::cpi::accounts::CreatePartnerMetadata {
                partner_metadata: accounts.partner_metadata.to_account_info(),
                payer: accounts.payer.to_account_info(),
                fee_claimer: accounts.fee_claimer.to_account_info(),
                system_program: accounts.system_program.to_account_info(),
                event_authority: accounts.dbc_event_authority.to_account_info(),
                program: accounts.dbc_program.to_account_info(),
            },
        ),
        metadata,
    )
}
