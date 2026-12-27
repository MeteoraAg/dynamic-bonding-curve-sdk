use anchor_lang::prelude::*;

use crate::dynamic_bonding_curve::{self, program::DynamicBondingCurve};

#[derive(Accounts)]
pub struct ClaimPartnerPoolCreationFee<'info> {
    /// CHECK: DBC checks that it is the pool's config.
    pub config: UncheckedAccount<'info>,
    /// CHECK: DBC checks that it is one of its pools.
    #[account(mut)]
    pub pool: UncheckedAccount<'info>,
    pub fee_claimer: Signer<'info>,
    /// CHECK: any account. The partner chooses where the SOL goes.
    #[account(mut)]
    pub fee_receiver: UncheckedAccount<'info>,
    /// CHECK: DBC checks the address.
    pub dbc_event_authority: UncheckedAccount<'info>,
    pub dbc_program: Program<'info, DynamicBondingCurve>,
}

pub fn claim_partner_pool_creation_fee(ctx: Context<ClaimPartnerPoolCreationFee>) -> Result<()> {
    let accounts = ctx.accounts;

    dynamic_bonding_curve::cpi::claim_partner_pool_creation_fee(CpiContext::new(
        accounts.dbc_program.key(),
        dynamic_bonding_curve::cpi::accounts::ClaimPartnerPoolCreationFee {
            config: accounts.config.to_account_info(),
            pool: accounts.pool.to_account_info(),
            fee_claimer: accounts.fee_claimer.to_account_info(),
            fee_receiver: accounts.fee_receiver.to_account_info(),
            event_authority: accounts.dbc_event_authority.to_account_info(),
            program: accounts.dbc_program.to_account_info(),
        },
    ))
}
