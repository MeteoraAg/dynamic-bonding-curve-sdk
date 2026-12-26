use anchor_lang::prelude::*;

pub mod instructions;

use instructions::*;

declare_id!("CpiExampLe111111111111111111111111111111111");

declare_program!(dynamic_bonding_curve);

/// The treasury is a PDA of this seed and its authority's address. It is the creator of the pools
/// and owns the fees they pay it, and only its authority can use it.
#[constant]
pub const TREASURY_SEED: &[u8] = b"treasury";

#[program]
pub mod cpi_example {
    use super::*;

    /// Swaps an exact amount from the user's wallet and returns what the user received.
    pub fn swap<'info>(
        ctx: Context<'info, Swap<'info>>,
        amount_in: u64,
        minimum_amount_out: u64,
    ) -> Result<u64> {
        instructions::swap(ctx, amount_in, minimum_amount_out)
    }

    /// Launches a token: creates its mint and its pool, with the treasury as the pool's creator.
    pub fn create_pool(
        ctx: Context<CreatePool>,
        name: String,
        symbol: String,
        uri: String,
    ) -> Result<()> {
        instructions::create_pool(ctx, name, symbol, uri)
    }

    /// Claims the creator's share of the trading fees into the treasury, up to the maximums.
    pub fn claim_creator_trading_fee(
        ctx: Context<ClaimCreatorTradingFee>,
        max_base_amount: u64,
        max_quote_amount: u64,
    ) -> Result<()> {
        instructions::claim_creator_trading_fee(ctx, max_base_amount, max_quote_amount)
    }

    /// Sends the treasury's tokens to the authority.
    pub fn withdraw(ctx: Context<Withdraw>, amount: u64) -> Result<()> {
        instructions::withdraw(ctx, amount)
    }
}
