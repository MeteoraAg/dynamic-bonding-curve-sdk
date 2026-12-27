use anchor_lang::prelude::*;

pub mod instructions;

use instructions::*;

declare_id!("CpiExampLe111111111111111111111111111111111");

declare_program!(dynamic_bonding_curve);

use dynamic_bonding_curve::types::{
    ConfigParameters, CreatePartnerMetadataParameters, CreateVirtualPoolMetadataParameters,
    InitializePoolParameters, SwapParameters2, TransferFeeParameters, TransferHookAccountsInfo,
};

#[program]
pub mod cpi_example {
    use super::*;

    /// Swaps on a pool and returns what the user received.
    pub fn swap2<'info>(ctx: Context<'info, Swap2<'info>>, params: SwapParameters2) -> Result<u64> {
        instructions::swap2(ctx, params)
    }

    /// Swaps on a transfer hook pool and returns what the user received.
    pub fn swap2_with_transfer_hook<'info>(
        ctx: Context<'info, Swap2WithTransferHook<'info>>,
        params: SwapParameters2,
        transfer_hook_accounts_info: TransferHookAccountsInfo,
    ) -> Result<u64> {
        instructions::swap2_with_transfer_hook(ctx, params, transfer_hook_accounts_info)
    }

    /// Publishes the partner's name, website and logo.
    pub fn create_partner_metadata(
        ctx: Context<CreatePartnerMetadata>,
        metadata: CreatePartnerMetadataParameters,
    ) -> Result<()> {
        instructions::create_partner_metadata(ctx, metadata)
    }

    /// Creates the partner's config, which sets the terms of the pools made with it.
    pub fn create_config2<'info>(
        ctx: Context<'info, CreateConfig2<'info>>,
        config_parameters: ConfigParameters,
        transfer_fee_parameters: Option<TransferFeeParameters>,
    ) -> Result<()> {
        instructions::create_config2(ctx, config_parameters, transfer_fee_parameters)
    }

    /// Creates a config whose pools have a base mint with a transfer hook.
    pub fn create_config_with_transfer_hook<'info>(
        ctx: Context<'info, CreateConfigWithTransferHook<'info>>,
        config_parameters: ConfigParameters,
    ) -> Result<()> {
        instructions::create_config_with_transfer_hook(ctx, config_parameters)
    }

    /// Launches an SPL Token and its pool.
    pub fn initialize_virtual_pool_with_spl_token<'info>(
        ctx: Context<'info, InitializeVirtualPoolWithSplToken<'info>>,
        params: InitializePoolParameters,
    ) -> Result<()> {
        instructions::initialize_virtual_pool_with_spl_token(ctx, params)
    }

    /// Launches a Token 2022 token and its pool.
    pub fn initialize_virtual_pool_with_token2022<'info>(
        ctx: Context<'info, InitializeVirtualPoolWithToken2022<'info>>,
        params: InitializePoolParameters,
    ) -> Result<()> {
        instructions::initialize_virtual_pool_with_token2022(ctx, params)
    }

    /// Launches a Token 2022 token with a transfer hook and its pool.
    pub fn initialize_virtual_pool_with_token2022_transfer_hook<'info>(
        ctx: Context<'info, InitializeVirtualPoolWithToken2022TransferHook<'info>>,
        params: InitializePoolParameters,
    ) -> Result<()> {
        instructions::initialize_virtual_pool_with_token2022_transfer_hook(ctx, params)
    }

    /// Publishes the pool's name, website and logo.
    pub fn create_virtual_pool_metadata(
        ctx: Context<CreateVirtualPoolMetadata>,
        metadata: CreateVirtualPoolMetadataParameters,
    ) -> Result<()> {
        instructions::create_virtual_pool_metadata(ctx, metadata)
    }

    /// Hands the creator's rights on a pool to another wallet.
    pub fn transfer_pool_creator<'info>(
        ctx: Context<'info, TransferPoolCreator<'info>>,
    ) -> Result<()> {
        instructions::transfer_pool_creator(ctx)
    }

    /// Claims the partner's share of the trading fees, up to the maximums.
    pub fn claim_trading_fee2<'info>(
        ctx: Context<'info, ClaimTradingFee2<'info>>,
        max_amount_a: u64,
        max_amount_b: u64,
        transfer_hook_accounts_info: TransferHookAccountsInfo,
    ) -> Result<()> {
        instructions::claim_trading_fee2(
            ctx,
            max_amount_a,
            max_amount_b,
            transfer_hook_accounts_info,
        )
    }

    /// Claims the creator's share of the trading fees, up to the maximums.
    pub fn claim_creator_trading_fee2<'info>(
        ctx: Context<'info, ClaimCreatorTradingFee2<'info>>,
        max_base_amount: u64,
        max_quote_amount: u64,
        transfer_hook_accounts_info: TransferHookAccountsInfo,
    ) -> Result<()> {
        instructions::claim_creator_trading_fee2(
            ctx,
            max_base_amount,
            max_quote_amount,
            transfer_hook_accounts_info,
        )
    }

    /// Claims the partner's share of a pool's creation fee.
    pub fn claim_partner_pool_creation_fee(
        ctx: Context<ClaimPartnerPoolCreationFee>,
    ) -> Result<()> {
        instructions::claim_partner_pool_creation_fee(ctx)
    }

    /// Withdraws the partner's share of the quote raised above the migration threshold.
    pub fn partner_withdraw_surplus(ctx: Context<PartnerWithdrawSurplus>) -> Result<()> {
        instructions::partner_withdraw_surplus(ctx)
    }

    /// Withdraws the creator's share of the quote raised above the migration threshold.
    pub fn creator_withdraw_surplus(ctx: Context<CreatorWithdrawSurplus>) -> Result<()> {
        instructions::creator_withdraw_surplus(ctx)
    }

    /// Withdraws the partner's or the creator's share of the migration fee.
    pub fn withdraw_migration_fee(ctx: Context<WithdrawMigrationFee>, flag: u8) -> Result<()> {
        instructions::withdraw_migration_fee(ctx, flag)
    }

    /// Sends the leftover base tokens of a migrated pool to the leftover receiver.
    pub fn withdraw_leftover(ctx: Context<WithdrawLeftover>) -> Result<()> {
        instructions::withdraw_leftover(ctx)
    }

    /// Locks the creator's vesting tokens once the curve is complete.
    pub fn create_locker(ctx: Context<CreateLocker>) -> Result<()> {
        instructions::create_locker(ctx)
    }

    /// Moves a completed pool's liquidity into a new DAMM v2 pool.
    pub fn migration_damm_v2<'info>(ctx: Context<'info, MigrationDammV2<'info>>) -> Result<()> {
        instructions::migration_damm_v2(ctx)
    }
}
