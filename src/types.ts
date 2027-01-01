import type {
    Account,
    AccountMeta,
    Address,
    Instruction,
    KeyPairSigner,
    TransactionSigner,
} from '@solana/kit'
import type { Mint } from '@solana-program/token-2022'
import type {
    BaseFeeConfig,
    ConfigParameters as GeneratedConfigParameters,
    ConfigWithTransferHook,
    CreatePartnerMetadataParameters,
    CreateVirtualPoolMetadataParameters,
    DynamicFeeConfig,
    DynamicFeeParameters,
    LiquidityDistributionParameters,
    LiquidityVestingInfoParams as GeneratedLiquidityVestingInfoParams,
    LockedVestingParams as GeneratedLockedVestingParams,
    MeteoraDammMigrationMetadata,
    MigratedPoolFee,
    MigrationFee,
    MigratedPoolMarketCapFeeSchedulerParams as GeneratedMigratedPoolMarketCapFeeSchedulerParams,
    PartnerMetadata,
    PoolConfigState,
    PoolFeeParameters as GeneratedPoolFeeParameters,
    PoolFeesConfig,
    SwapResult,
    SwapResult2,
    TokenBadge,
    TokenSupplyParams,
    TransferFeeParameters,
    TransferHookAccountsInfo,
    TransferHookPool,
    VirtualPool,
    VirtualPoolMetadata,
    VolatilityTracker,
} from './generated/dynamic-bonding-curve'

export type {
    BaseFeeConfig,
    ConfigWithTransferHook,
    CreatePartnerMetadataParameters,
    CreateVirtualPoolMetadataParameters,
    DynamicFeeConfig,
    DynamicFeeParameters,
    LiquidityDistributionParameters,
    MeteoraDammMigrationMetadata,
    MigratedPoolFee,
    MigrationFee,
    PartnerMetadata,
    PoolFeesConfig,
    SwapResult,
    SwapResult2,
    TokenBadge,
    TransferFeeParameters,
    TransferHookAccountsInfo,
    TransferHookPool,
    VirtualPool,
    VirtualPoolMetadata,
    VolatilityTracker,
}

export type ProgramAccount<T> = { publicKey: Address; account: T }

export type ConfigParameters = Omit<
    GeneratedConfigParameters,
    'poolFees' | 'tokenSupply'
> & {
    poolFees: PoolFeeParameters
    tokenSupply: TokenSupplyParams | null
}
export type LockedVestingParameters = GeneratedLockedVestingParams
export type PoolFeeParameters = Omit<
    GeneratedPoolFeeParameters,
    'dynamicFee'
> & {
    dynamicFee: DynamicFeeParameters | null
}
export type MigratedPoolMarketCapFeeSchedulerParameters =
    GeneratedMigratedPoolMarketCapFeeSchedulerParams
export type LiquidityVestingInfoParameters = GeneratedLiquidityVestingInfoParams

// A config is a PoolConfig account or the struct inside a
// ConfigWithTransferHook account, which has no discriminator.
export type PoolConfig = PoolConfigState

// The fields the quote math reads. A PoolConfig and a VirtualPool satisfy
// them, and so does a buildCurve result before the accounts exist.
export type QuoteDynamicFee = Pick<
    DynamicFeeConfig,
    'initialized' | 'binStep' | 'variableFeeControl'
>
export type QuotePoolFees = {
    baseFee: Pick<
        BaseFeeConfig,
        | 'cliffFeeNumerator'
        | 'firstFactor'
        | 'secondFactor'
        | 'thirdFactor'
        | 'baseFeeMode'
    >
    dynamicFee: QuoteDynamicFee
}
export type QuoteVolatilityTracker = Pick<
    VolatilityTracker,
    'volatilityAccumulator'
>
export type QuotePoolConfig = Pick<
    PoolConfig,
    | 'collectFeeMode'
    | 'sqrtStartPrice'
    | 'migrationQuoteThreshold'
    | 'migrationSqrtPrice'
    | 'curve'
    | 'enableFirstSwapWithMinFee'
    | 'quoteTokenFlag'
    | 'transferFeeFlag'
    | 'transferFeeBasisPoints'
> & { poolFees: QuotePoolFees; quoteMint?: Address }
export type QuoteVirtualPool = {
    poolState: Pick<
        VirtualPool['poolState'],
        'sqrtPrice' | 'quoteReserve' | 'activationPoint' | 'hasSwap'
    > & { volatilityTracker: QuoteVolatilityTracker }
}

export enum ActivationType {
    Slot = 0,
    Timestamp = 1,
}

export enum TokenType {
    SPLToken = 0,
    Token2022 = 1,
}

export enum CollectFeeMode {
    QuoteToken = 0,
    OutputToken = 1,
}

export enum MigratedCollectFeeMode {
    QuoteToken = 0,
    OutputToken = 1,
    Compounding = 2,
}

export enum DammV2DynamicFeeMode {
    Disabled = 0,
    Enabled = 1,
}

export enum DammV2BaseFeeMode {
    // fee = cliff_fee_numerator - passed_period * reduction_factor
    // passed_period = (current_point - activation_point) / period_frequency
    FeeTimeSchedulerLinear = 0,
    // fee = cliff_fee_numerator * (1-reduction_factor/10_000)^passed_period
    FeeTimeSchedulerExponential = 1,
    // rate limiter
    RateLimiter = 2,
    // fee = cliff_fee_numerator - passed_period * reduction_factor
    // passed_period = changed_price / sqrt_price_step_bps
    // passed_period = (current_sqrt_price - init_sqrt_price) * 10_000 / init_sqrt_price / sqrt_price_step_bps
    FeeMarketCapSchedulerLinear = 3,
    // fee = cliff_fee_numerator * (1-reduction_factor/10_000)^passed_period
    FeeMarketCapSchedulerExponential = 4,
}

export enum MigrationOption {
    /** @deprecated New configs and pools cannot use DAMM v1 migration, and existing pools can no longer migrate from DAMM v1 release 0.6.0. */
    MET_DAMM = 0,
    MET_DAMM_V2 = 1,
}

export enum BaseFeeMode {
    FeeSchedulerLinear = 0,
    FeeSchedulerExponential = 1,
    /** @deprecated New configs and pools cannot use RateLimiter. Existing pools are unaffected. */
    RateLimiter = 2,
}

export enum MigrationFeeOption {
    FixedBps25 = 0,
    FixedBps30 = 1,
    FixedBps100 = 2,
    FixedBps200 = 3,
    FixedBps400 = 4,
    FixedBps600 = 5,
    Customizable = 6, // only for DAMM v2
}

export enum TokenDecimal {
    SIX = 6,
    SEVEN = 7,
    EIGHT = 8,
    NINE = 9,
}

export enum TradeDirection {
    BaseToQuote = 0,
    QuoteToBase = 1,
}

export enum Rounding {
    Up,
    Down,
}

export enum TokenAuthorityOption {
    // Creator has permission to update update_authority
    CreatorUpdateAuthority = 0,
    // No one has permission to update the authority
    Immutable = 1,
    // Partner has permission to update update_authority
    PartnerUpdateAuthority = 2,
    // Creator has permission as mint_authority and update_authority
    CreatorUpdateAndMintAuthority = 3,
    // Partner has permission as mint_authority and update_authority
    PartnerUpdateAndMintAuthority = 4,
}

export enum SwapMode {
    ExactIn = 0,
    PartialFill = 1,
    ExactOut = 2,
}

export enum TransferFeeWithheldAuthority {
    Partner = 0,
    Creator = 1,
}

export enum MigratedTransferFeeAuthorityOption {
    Immutable = 0,
    RevokeZeroFee = 1,
    Creator = 2,
    Partner = 3,
}

export type CreateConfigParams = ConfigParameters & {
    config: TransactionSigner
    feeClaimer: Address
    leftoverReceiver: Address
    quoteMint: Address
    payer: TransactionSigner
    /** @deprecated The SDK derives the quote mint's token badge when the mint needs one, and throws if this is a different address. */
    tokenBadge?: Address
}

export type CreateConfig2Params = CreateConfigParams & {
    transferFeeParameters?: TransferFeeParameters | null
}

export type CreateConfigWithTransferHookParams = CreateConfigParams & {
    transferHookProgram: Address
}

export type CreateDammV1MigrationMetadataParams = {
    virtualPool: Address
    config: Address
    payer: TransactionSigner
}

// firstFactor - feeScheduler: numberOfPeriod, rateLimiter: feeIncrementBps
// secondFactor - feeScheduler: periodFrequency, rateLimiter: maxLimiterDuration
// thirdFactor - feeScheduler: reductionFactor, rateLimiter: referenceAmount
// baseFeeMode - BaseFeeMode
export type BaseFee = Omit<BaseFeeConfig, 'padding0'>

export type TokenConfig = {
    tokenType: TokenType
    tokenBaseDecimal: TokenDecimal
    tokenQuoteDecimal: number
    tokenAuthorityOption: TokenAuthorityOption
    totalTokenSupply: number
    leftover: number
}

export type FeeSchedulerParams = {
    startingFeeBps: number
    endingFeeBps: number
    numberOfPeriod: number
    totalDuration: number
}

export type RateLimiterParams = {
    baseFeeBps: number
    feeIncrementBps: number
    referenceAmount: number
    maxLimiterDuration: number
}

export type BaseFeeParams =
    | {
          baseFeeMode:
              | BaseFeeMode.FeeSchedulerLinear
              | BaseFeeMode.FeeSchedulerExponential
          feeSchedulerParam: FeeSchedulerParams
      }
    | {
          baseFeeMode: BaseFeeMode.RateLimiter
          rateLimiterParam: RateLimiterParams
      }

export type FeeConfig = {
    baseFeeParams: BaseFeeParams
    dynamicFeeEnabled: boolean
    collectFeeMode: CollectFeeMode
    creatorTradingFeePercentage: number
    poolCreationFee: number
    enableFirstSwapWithMinFee: boolean
}

export type MigratedPoolFeeConfig = {
    collectFeeMode: MigratedCollectFeeMode
    dynamicFee: DammV2DynamicFeeMode
    poolFeeBps: number
    compoundingFeeBps?: number
    baseFeeMode?: DammV2BaseFeeMode
    marketCapFeeSchedulerParams?: MigratedPoolMarketCapFeeSchedulerParams
}

export type MigratedPoolMarketCapFeeSchedulerParams = {
    endingBaseFeeBps: number
    numberOfPeriod: number
    priceMultiple: number
    schedulerExpirationDuration: number
}

export type MigrationConfig = {
    migrationOption: MigrationOption
    migrationFeeOption: MigrationFeeOption
    migrationFee: MigrationFee
    migratedPoolFee?: MigratedPoolFeeConfig
}

export type LiquidityVestingInfoParams = {
    vestingPercentage: number
    bpsPerPeriod: number
    numberOfPeriods: number
    cliffDurationFromMigrationTime: number
    totalDuration: number
}

export type LiquidityDistributionConfig = {
    partnerPermanentLockedLiquidityPercentage: number
    partnerLiquidityPercentage: number
    partnerLiquidityVestingInfoParams?: LiquidityVestingInfoParams
    creatorPermanentLockedLiquidityPercentage: number
    creatorLiquidityPercentage: number
    creatorLiquidityVestingInfoParams?: LiquidityVestingInfoParams
}

export type LockedVestingParams = {
    totalLockedVestingAmount: number
    numberOfVestingPeriod: number
    cliffUnlockAmount: number
    totalVestingDuration: number
    cliffDurationFromMigrationTime: number
}

export type BuildCurveBaseParams = {
    token: TokenConfig
    fee: FeeConfig
    migration: MigrationConfig
    liquidityDistribution: LiquidityDistributionConfig
    lockedVesting: LockedVestingParams
    activationType: ActivationType
}

export type BuildCurveParams = BuildCurveBaseParams & {
    percentageSupplyOnMigration: number
    migrationQuoteThreshold: number
}

export type BuildCurveWithMarketCapParams = BuildCurveBaseParams & {
    initialMarketCap: number
    migrationMarketCap: number
}

export type BuildCurveWithTwoSegmentsParams = BuildCurveBaseParams & {
    initialMarketCap: number
    migrationMarketCap: number
    percentageSupplyOnMigration: number
}

export type BuildCurveWithMidPriceParams = BuildCurveBaseParams & {
    initialMarketCap: number
    migrationMarketCap: number
    midPrice: number
    percentageSupplyOnMigration: number
}

export type BuildCurveWithLiquidityWeightsParams = BuildCurveBaseParams & {
    initialMarketCap: number
    migrationMarketCap: number
    liquidityWeights: number[]
}

export type BuildCurveWithCustomSqrtPricesParams = BuildCurveBaseParams & {
    sqrtPrices: bigint[] // Array of custom sqrt prices (must be in ascending order)
    liquidityWeights?: number[] // Optional weights for each segment. If not provided, liquidity is distributed evenly
}

export type InitializePoolBaseParams = {
    name: string
    symbol: string
    uri: string
    pool: Address
    config: Address
    payer: TransactionSigner
    poolCreator: TransactionSigner
    baseMint: TransactionSigner
    baseVault: Address
    quoteVault: Address
    quoteMint: Address
    /** @deprecated The SDK derives the quote mint's token badge when the mint needs one, and throws if this is a different address. */
    tokenBadge?: Address
}

export type CreatePoolParams = {
    name: string
    symbol: string
    uri: string
    payer: TransactionSigner
    poolCreator: TransactionSigner
    config: Address
    baseMint: TransactionSigner
    /** @deprecated The SDK derives the quote mint's token badge when the mint needs one, and throws if this is a different address. */
    tokenBadge?: Address
}

export type CreatePoolWithTransferHookParams = CreatePoolParams & {
    /** Defaults to the config's transfer hook program; a different program throws. */
    transferHookProgram?: Address
}

export type CreateConfigAndPoolParams = CreateConfigParams & {
    preCreatePoolParam: CreatePoolBaseParams
    transferFeeParameters?: TransferFeeParameters | null
}

export type CreateConfigAndPoolWithFirstBuyParams =
    CreateConfigAndPoolParams & {
        firstBuyParam?: FirstBuyParams
    }

export type CreateConfigAndPoolWithTransferHookParams =
    CreateConfigWithTransferHookParams & {
        preCreatePoolParam: CreatePoolBaseParams
    }

export type CreateConfigAndPoolWithFirstBuyWithTransferHookParams =
    CreateConfigAndPoolWithTransferHookParams & {
        firstBuyParam?: FirstBuyWithTransferHookParams
    }

export type CreatePoolWithFirstBuyParams = {
    createPoolParam: CreatePoolParams
    firstBuyParam?: FirstBuyParams
}

export type CreatePoolWithFirstBuyWithTransferHookParams = {
    createPoolParam: CreatePoolWithTransferHookParams
    firstBuyParam?: FirstBuyWithTransferHookParams
}

export type CreatePoolWithPartnerAndCreatorFirstBuyParams = {
    createPoolParam: CreatePoolParams
    partnerFirstBuyParam?: PartnerFirstBuyParams
    creatorFirstBuyParam?: CreatorFirstBuyParams
}

export type CreatePoolWithPartnerAndCreatorFirstBuyWithTransferHookParams = {
    createPoolParam: CreatePoolWithTransferHookParams
    partnerFirstBuyParam?: PartnerFirstBuyWithTransferHookParams
    creatorFirstBuyParam?: CreatorFirstBuyWithTransferHookParams
}

export type CreatePoolBaseParams = {
    name: string
    symbol: string
    uri: string
    poolCreator: TransactionSigner
    baseMint: TransactionSigner
}

export type FirstBuyParams = {
    buyer: TransactionSigner
    receiver?: Address
    buyAmount: bigint
    minimumAmountOut: bigint
    referralTokenAccount: Address | null
}

export type TransferHookRemainingAccounts = {
    transferHookAccountsInfo: TransferHookAccountsInfo
    transferHookAccounts: AccountMeta[]
}

export type FirstBuyWithTransferHookParams = FirstBuyParams &
    TransferHookRemainingAccounts

export type PartnerFirstBuyParams = {
    partner: TransactionSigner
    receiver: Address
    buyAmount: bigint
    minimumAmountOut: bigint
    referralTokenAccount: Address | null
}

export type PartnerFirstBuyWithTransferHookParams = PartnerFirstBuyParams &
    TransferHookRemainingAccounts

export type CreatorFirstBuyParams = {
    creator: TransactionSigner
    receiver: Address
    buyAmount: bigint
    minimumAmountOut: bigint
    referralTokenAccount: Address | null
}

export type CreatorFirstBuyWithTransferHookParams = CreatorFirstBuyParams &
    TransferHookRemainingAccounts

export type SwapParams = {
    owner: TransactionSigner
    pool: Address
    amountIn: bigint
    minimumAmountOut: bigint
    swapBaseForQuote: boolean
    referralTokenAccount: Address | null
    /** Pays for token account creation; owner signs the swap itself. */
    payer?: TransactionSigner
    /** Receives the output in its associated token account. Defaults to owner. */
    receiver?: Address
}

export type Swap2Params = {
    owner: TransactionSigner
    pool: Address
    swapBaseForQuote: boolean
    referralTokenAccount: Address | null
    /** Pays for token account creation; owner signs the swap itself. */
    payer?: TransactionSigner
    /** Receives the output in its associated token account. Defaults to owner. */
    receiver?: Address
} & (
    | {
          swapMode: SwapMode.ExactIn
          amountIn: bigint
          minimumAmountOut: bigint
      }
    | {
          swapMode: SwapMode.PartialFill
          amountIn: bigint
          minimumAmountOut: bigint
      }
    | {
          swapMode: SwapMode.ExactOut
          amountOut: bigint
          maximumAmountIn: bigint
      }
)

export type SwapQuoteParams = {
    virtualPool: VirtualPool
    config: PoolConfig
    swapBaseForQuote: boolean
    amountIn: bigint
    slippageBps?: number
    hasReferral?: boolean
    /** True only for the pool's first swap when bundled with initialize_pool, such as the partner's buy in a partner-and-creator first buy. */
    eligibleForFirstSwapWithMinFee?: boolean
    currentPoint: bigint
} & QuoteTransferFees

export type QuoteTransferFees = {
    currentEpoch?: bigint
    baseMint?: Account<Mint>
    quoteMint?: Account<Mint>
    baseTransferFeeBasisPoints?: number
}

export type SwapQuote2Params = {
    virtualPool: VirtualPool
    config: PoolConfig
    swapBaseForQuote: boolean
    hasReferral?: boolean
    /** True only for the pool's first swap when bundled with initialize_pool, such as the partner's buy in a partner-and-creator first buy. */
    eligibleForFirstSwapWithMinFee?: boolean
    currentPoint: bigint
    slippageBps?: number
} & (
    | {
          swapMode: SwapMode.ExactIn
          amountIn: bigint
      }
    | {
          swapMode: SwapMode.PartialFill
          amountIn: bigint
      }
    | {
          swapMode: SwapMode.ExactOut
          amountOut: bigint
      }
) &
    QuoteTransferFees

export type SimulatedQuoteBaseParams = {
    config: ConfigParameters | PoolConfig
    swapBaseForQuote: boolean
    slippageBps?: number
    hasReferral?: boolean
    currentPoint?: bigint
    eligibleForFirstSwapWithMinFee?: boolean
    /** Must match the stored flag when `config` is a decoded PoolConfig. */
    quoteTokenFlag?: number
} & QuoteTransferFees

export type SimulatedQuoteFromInputAmountParams = SimulatedQuoteBaseParams & {
    amountIn: bigint
    swapMode?: SwapMode.ExactIn | SwapMode.PartialFill
}

export type SimulatedQuoteFromOutputAmountParams = SimulatedQuoteBaseParams & {
    amountOut: bigint
}

export type MigrateToDammV1Params = {
    payer: TransactionSigner
    pool: Address
    /** Defaults to the config for the pool config's migrationFeeOption. */
    dammConfig?: Address
}

export type MigrateToDammV2Params = MigrateToDammV1Params

export type MigrateToDammV2Response = {
    instructions: Instruction[]
    firstPositionNftKeypair: KeyPairSigner
    secondPositionNftKeypair: KeyPairSigner
}

export type DammLpTokenParams = {
    payer: TransactionSigner
    pool: Address
    /** Defaults to the config for the pool config's migrationFeeOption. */
    dammConfig?: Address
    isPartner: boolean
}

export type CreateLockerParams = {
    payer: TransactionSigner
    pool: Address
}

export type ClaimPartnerTradingFeeParams = {
    feeClaimer: TransactionSigner
    payer: TransactionSigner
    pool: Address
    maxBaseAmount: bigint
    maxQuoteAmount: bigint
    receiver?: Address
}

export type ClaimPartnerTradingFeeToReceiverParams = {
    feeClaimer: TransactionSigner
    payer: TransactionSigner
    pool: Address
    maxBaseAmount: bigint
    maxQuoteAmount: bigint
    receiver: Address
}

export type ClaimCreatorTradingFeeParams = {
    creator: TransactionSigner
    payer: TransactionSigner
    pool: Address
    maxBaseAmount: bigint
    maxQuoteAmount: bigint
    receiver?: Address
}

export type ClaimCreatorTradingFeeToReceiverParams = {
    creator: TransactionSigner
    payer: TransactionSigner
    pool: Address
    maxBaseAmount: bigint
    maxQuoteAmount: bigint
    receiver: Address
}

export type PartnerWithdrawSurplusParams = {
    feeClaimer: TransactionSigner
    pool: Address
}

export type CreatorWithdrawSurplusParams = {
    creator: TransactionSigner
    pool: Address
}

export type WithdrawLeftoverParams = {
    payer: TransactionSigner
    pool: Address
    /** The config's leftover receiver, which signs when the transfer charges a fee. */
    leftoverReceiver?: TransactionSigner
}

export type CreateVirtualPoolMetadataParams = {
    virtualPool: Address
    name: string
    website: string
    logo: string
    creator: TransactionSigner
    payer: TransactionSigner
}

export type CreatePartnerMetadataParams = {
    name: string
    website: string
    logo: string
    feeClaimer: TransactionSigner
    payer: TransactionSigner
}

export type TransferPoolCreatorParams = {
    pool: Address
    creator: TransactionSigner
    newCreator: Address
}

export type WithdrawMigrationFeeParams = {
    pool: Address
    sender: TransactionSigner // sender is creator or partner
}

export type ClaimPartnerPoolCreationFeeParams = {
    pool: Address
    feeClaimer: TransactionSigner
    feeReceiver: Address
}

export type MigratedPoolFeeResult = {
    migratedPoolFee: {
        collectFeeMode: MigratedCollectFeeMode
        dynamicFee: DammV2DynamicFeeMode
        poolFeeBps: number
    }
    migratedPoolBaseFeeMode: DammV2BaseFeeMode
    migratedPoolMarketCapFeeSchedulerParams: MigratedPoolMarketCapFeeSchedulerParameters
    migrationFeeOption: MigrationFeeOption
    compoundingFeeBps: number
}

export interface BaseFeeHandler {
    getMinBaseFeeNumerator(): bigint
    getBaseFeeNumeratorFromIncludedFeeAmount(
        currentPoint: bigint,
        activationPoint: bigint,
        tradeDirection: TradeDirection,
        includedFeeAmount: bigint
    ): bigint
    getBaseFeeNumeratorFromExcludedFeeAmount(
        currentPoint: bigint,
        activationPoint: bigint,
        tradeDirection: TradeDirection,
        excludedFeeAmount: bigint
    ): bigint
}

export interface FeeMode {
    feesOnInput: boolean
    feesOnBaseToken: boolean
    hasReferral: boolean
}

export interface SwapQuoteResult extends SwapResult {
    minimumAmountOut: bigint
    includedTransferFeeAmountIn: bigint
    excludedTransferFeeAmountOut: bigint
}

export interface SwapQuote2Result extends SwapResult2 {
    minimumAmountOut?: bigint
    maximumAmountIn?: bigint
    includedTransferFeeAmountIn: bigint
    excludedTransferFeeAmountOut: bigint
}

export interface FeeOnAmountResult {
    amount: bigint
    protocolFee: bigint
    tradingFee: bigint
    referralFee: bigint
}

export interface PrepareSwapParams {
    inputMint: Address
    outputMint: Address
    inputTokenProgram: Address
    outputTokenProgram: Address
}

export interface SwapAmount {
    outputAmount: bigint
    nextSqrtPrice: bigint
    amountLeft: bigint
}
