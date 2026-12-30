use num_enum::{IntoPrimitive, TryFromPrimitive};

pub use crate::dynamic_bonding_curve::accounts::{
    ConfigWithTransferHook, PartnerMetadata, PoolConfig, TokenBadge, TransferHookPool, VirtualPool,
    VirtualPoolMetadata,
};
pub use crate::dynamic_bonding_curve::types::{
    BaseFeeConfig, DynamicFeeConfig, LiquidityDistributionConfig, PoolFeesConfig, PoolState,
    SwapResult2, VolatilityTracker,
};

#[repr(u8)]
#[derive(Clone, Copy, Debug, PartialEq, Eq, IntoPrimitive, TryFromPrimitive)]
pub enum CollectFeeMode {
    /// Fees are taken in the quote token: from the output when selling the base
    /// token, from the input otherwise.
    QuoteToken,
    /// Fees are taken in the swap's output token.
    OutputToken,
}

#[repr(u8)]
#[derive(Clone, Copy, Debug, PartialEq, Eq, IntoPrimitive, TryFromPrimitive)]
pub enum SwapMode {
    ExactIn,
    PartialFill,
    ExactOut,
}

#[repr(u8)]
#[derive(Clone, Copy, Debug, PartialEq, Eq, IntoPrimitive, TryFromPrimitive)]
pub enum TradeDirection {
    BaseToQuote,
    QuoteToBase,
}

#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct FeeMode {
    pub fees_on_input: bool,
    pub fees_on_base_token: bool,
    pub has_referral: bool,
}

impl FeeMode {
    pub fn get_fee_mode(
        collect_fee_mode: CollectFeeMode,
        trade_direction: TradeDirection,
        has_referral: bool,
    ) -> FeeMode {
        let (fees_on_input, fees_on_base_token) = match (collect_fee_mode, trade_direction) {
            (CollectFeeMode::OutputToken, TradeDirection::BaseToQuote) => (false, false),
            (CollectFeeMode::OutputToken, TradeDirection::QuoteToBase) => (false, true),
            (CollectFeeMode::QuoteToken, TradeDirection::BaseToQuote) => (false, false),
            (CollectFeeMode::QuoteToken, TradeDirection::QuoteToBase) => (true, false),
        };

        FeeMode {
            fees_on_input,
            fees_on_base_token,
            has_referral,
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct SplitFees {
    pub trading_fee: u64,
    pub protocol_fee: u64,
    pub referral_fee: u64,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct FeeOnAmountResult {
    pub amount: u64,
    pub trading_fee: u64,
    pub protocol_fee: u64,
    pub referral_fee: u64,
}
