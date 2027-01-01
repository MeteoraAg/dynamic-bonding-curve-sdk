package dbc

import (
	"context"
	"encoding/binary"
	"fmt"

	"github.com/gagliardetto/solana-go"
	token2022 "github.com/gagliardetto/solana-go/programs/token-2022"

	"github.com/MeteoraAg/dynamic-bonding-curve-sdk/go/dynamicbondingcurve"
)

const (
	configVersion = 1

	minTokenDecimals = 6
	maxTokenDecimals = 9

	minPoolCreationFee = 1_000_000
	maxPoolCreationFee = 100_000_000_000

	maxMigrationFeePercentage = 99

	minMigratedPoolFeeBps = 10
	maxMigratedPoolFeeBps = 1_000
	// minMigratedFeeNumerator is the lowest fee of a DAMM v2 pool.
	minMigratedFeeNumerator = 100_000

	maxTransferFeeBps = 1_000
)

// CreateConfigParams are the parameters of [Client.CreateConfig].
type CreateConfigParams struct {
	// Config is the address of a new keypair, which signs.
	Config solana.PublicKey
	// Payer signs, and pays for the config.
	Payer solana.PublicKey
	// FeeClaimer is the partner, who claims its share of the fees and of the
	// migrated liquidity.
	FeeClaimer solana.PublicKey
	// LeftoverReceiver gets the base tokens that are left after the migration of
	// a token with a fixed supply.
	LeftoverReceiver solana.PublicKey
	QuoteMint        solana.PublicKey
	// Parameters are the curve, fees and migration settings, from one of the
	// BuildCurve functions.
	Parameters dynamicbondingcurve.ConfigParameters
	// TransferFee gives the base tokens a Token-2022 transfer fee. Optional.
	TransferFee *dynamicbondingcurve.TransferFeeParameters
	// TransferHookProgram gives the base tokens a Token-2022 transfer hook, until
	// their curve is complete. Optional.
	TransferHookProgram solana.PublicKey
}

// NewConfig is a config to be created by Instructions.
type NewConfig struct {
	// Config is what the program will store. [Client.CreatePool] takes it before
	// it is on chain.
	Config       Config
	Instructions []solana.Instruction
}

// CreateConfig builds the creation of a config. Pools are created from it with
// [Client.CreatePool].
func (c *Client) CreateConfig(ctx context.Context, params CreateConfigParams) (NewConfig, error) {
	if params.Config.IsZero() || params.Payer.IsZero() {
		return NewConfig{}, fmt.Errorf("%w: config or payer is not set", ErrInvalidParameter)
	}
	quote, err := c.fetchQuoteMint(ctx, params.QuoteMint)
	if err != nil {
		return NewConfig{}, err
	}
	config, err := newConfig(params, quote)
	if err != nil {
		return NewConfig{}, err
	}
	eventAuthority, err := findEventAuthority(dynamicbondingcurve.ProgramID)
	if err != nil {
		return NewConfig{}, err
	}
	var create solana.Instruction
	if params.TransferHookProgram.IsZero() {
		builder := dynamicbondingcurve.NewCreateConfig2InstructionBuilder().
			SetConfigParameters(params.Parameters).
			SetTransferFeeParameters(params.TransferFee).
			SetConfigAccount(params.Config).
			SetFeeClaimerAccount(params.FeeClaimer).
			SetLeftoverReceiverAccount(params.LeftoverReceiver).
			SetQuoteMintAccount(params.QuoteMint).
			SetPayerAccount(params.Payer).
			SetSystemProgramAccount(solana.SystemProgramID).
			SetEventAuthorityAccount(eventAuthority).
			SetProgramAccount(dynamicbondingcurve.ProgramID)
		builder.AccountMetaSlice = append(builder.AccountMetaSlice, quote.badgeAccounts()...)
		create, err = builder.ValidateAndBuild()
	} else {
		builder := dynamicbondingcurve.NewCreateConfigWithTransferHookInstructionBuilder().
			SetConfigParameters(params.Parameters).
			SetConfigAccount(params.Config).
			SetFeeClaimerAccount(params.FeeClaimer).
			SetLeftoverReceiverAccount(params.LeftoverReceiver).
			SetQuoteMintAccount(params.QuoteMint).
			SetTransferHookProgramAccount(params.TransferHookProgram).
			SetPayerAccount(params.Payer).
			SetSystemProgramAccount(solana.SystemProgramID).
			SetEventAuthorityAccount(eventAuthority).
			SetProgramAccount(dynamicbondingcurve.ProgramID)
		builder.AccountMetaSlice = append(builder.AccountMetaSlice, quote.badgeAccounts()...)
		create, err = builder.ValidateAndBuild()
	}
	if err != nil {
		return NewConfig{}, err
	}
	return NewConfig{Config: config, Instructions: []solana.Instruction{create}}, nil
}

// PreviewConfig returns what the program stores for a new config, without any
// request. With [PreviewPool] it quotes swaps before the config exists. The
// quote mint must not have a transfer fee.
func PreviewConfig(params CreateConfigParams, quoteTokenType TokenType) (Config, error) {
	return newConfig(params, quoteMint{address: params.QuoteMint, program: tokenProgram(quoteTokenType)})
}

// PreviewPool returns the state of a pool that is created from a config at
// currentPoint, for quotes before the pool exists.
func PreviewPool(config Config, currentPoint uint64) (dynamicbondingcurve.PoolState, error) {
	supply, err := initialBaseSupply(config.Data)
	return dynamicbondingcurve.PoolState{
		Config:                           config.Address,
		BaseReserve:                      supply,
		SqrtPrice:                        config.Data.SqrtStartPrice,
		ActivationPoint:                  currentPoint,
		PoolType:                         config.Data.TokenType,
		ProtocolLiquidityMigrationFeeBps: protocolMigrationFeeBps,
	}, err
}

// initialBaseSupply returns how much of the base token a pool starts with.
func initialBaseSupply(config dynamicbondingcurve.PoolConfigState) (uint64, error) {
	if config.FixedTokenSupplyFlag == 1 {
		return config.PreMigrationTokenSupply, nil
	}
	swapBase, err := configCurve(config).swapBaseWithBuffer(config.SwapBaseAmount)
	if err != nil {
		return 0, err
	}
	return baseSupply(swapBase, config.MigrationBaseThreshold, lockedVestingParams(config.LockedVestingConfig))
}

// newConfig checks the parameters of a config and returns what the program
// stores for them.
func newConfig(params CreateConfigParams, quote quoteMint) (Config, error) {
	if err := validateConfig(params); err != nil {
		return Config{}, err
	}
	p := params.Parameters
	needs, err := newCurveNeeds(p)
	if err != nil {
		return Config{}, err
	}
	if needs.migrationSqrtPrice.Cmp(maxSqrtPrice) >= 0 {
		return Config{}, fmt.Errorf("%w: the migration price is the highest price", ErrInvalidParameter)
	}
	if needs.swapBase == 0 || needs.migrationBase == 0 {
		return Config{}, fmt.Errorf("%w: the curve sells %d base tokens and migrates %d", ErrInvalidParameter, needs.swapBase, needs.migrationBase)
	}

	config := dynamicbondingcurve.PoolConfigState{
		QuoteMint:                   params.QuoteMint,
		FeeClaimer:                  params.FeeClaimer,
		LeftoverReceiver:            params.LeftoverReceiver,
		PoolFees:                    poolFeesConfig(p.PoolFees),
		PartnerLiquidityVestingInfo: liquidityVestingInfo(p.PartnerLiquidityVestingInfo),
		CreatorLiquidityVestingInfo: liquidityVestingInfo(p.CreatorLiquidityVestingInfo),
		CollectFeeMode:              p.CollectFeeMode,
		MigrationOption:             p.MigrationOption,
		ActivationType:              p.ActivationType,
		TokenDecimal:                p.TokenDecimal,
		Version:                     configVersion,
		TokenType:                   p.TokenType,
		QuoteTokenFlag:              quote.tokenFlag(),
		PartnerPermanentLockedLiquidityPercentage: p.PartnerPermanentLockedLiquidityPercentage,
		PartnerLiquidityPercentage:                p.PartnerLiquidityPercentage,
		CreatorPermanentLockedLiquidityPercentage: p.CreatorPermanentLockedLiquidityPercentage,
		CreatorLiquidityPercentage:                p.CreatorLiquidityPercentage,
		MigrationFeeOption:                        p.MigrationFeeOption,
		CreatorTradingFeePercentage:               p.CreatorTradingFeePercentage,
		TokenUpdateAuthority:                      p.TokenUpdateAuthority,
		MigrationFeePercentage:                    p.MigrationFee.FeePercentage,
		CreatorMigrationFeePercentage:             p.MigrationFee.CreatorFeePercentage,
		SwapBaseAmount:                            needs.swapBase,
		MigrationQuoteThreshold:                   p.MigrationQuoteThreshold,
		MigrationBaseThreshold:                    needs.migrationBase,
		LockedVestingConfig:                       lockedVestingConfig(p.LockedVesting),
		MigratedCollectFeeMode:                    p.MigratedPoolFee.CollectFeeMode,
		MigratedDynamicFee:                        p.MigratedPoolFee.DynamicFee,
		MigratedPoolFeeBps:                        p.MigratedPoolFee.PoolFeeBps,
		MigratedPoolBaseFeeMode:                   p.MigratedPoolBaseFeeMode,
		MigratedCompoundingFeeBps:                 p.CompoundingFeeBps,
		PoolCreationFee:                           p.PoolCreationFee,
		MigratedPoolBaseFeeBytes:                  marketCapSchedulerBytes(p.MigratedPoolMarketCapFeeSchedulerParams),
		SqrtStartPrice:                            p.SqrtStartPrice,
	}
	if config.MigrationSqrtPrice, err = toU128("migration sqrt price", needs.migrationSqrtPrice); err != nil {
		return Config{}, err
	}
	if p.EnableFirstSwapWithMinFee {
		config.EnableFirstSwapWithMinFee = 1
	}
	if fee := params.TransferFee; fee != nil {
		config.TransferFeeFlag = 1
		config.TransferFeeBasisPoints = fee.TransferFeeBasisPoints
		config.TransferFeeWithheldAuthority = fee.WithheldAuthority
		config.MigratedTransferFeeAuthorityOption = fee.MigratedTransferFeeAuthorityOption
	}
	for i, point := range p.Curve {
		config.Curve[i] = dynamicbondingcurve.LiquidityDistributionConfig(point)
	}
	if supply := p.TokenSupply; supply != nil {
		config.FixedTokenSupplyFlag = 1
		config.PreMigrationTokenSupply = supply.PreMigrationTokenSupply
		config.PostMigrationTokenSupply = supply.PostMigrationTokenSupply
		if err := checkFixedSupply(*supply, needs); err != nil {
			return Config{}, err
		}
	}
	if MigratedCollectFeeMode(config.MigratedCollectFeeMode) == MigratedCollectFeeModeCompounding {
		if err := checkCompoundingDeposit(needs, baseTransferFee(config), quote.transferFee); err != nil {
			return Config{}, err
		}
	}
	if params.TransferFee != nil || quote.hasTransferFee {
		if !params.TransferHookProgram.IsZero() {
			return Config{}, fmt.Errorf("%w: a config with a transfer hook cannot have a transfer fee, on the base or the quote token", ErrInvalidParameter)
		}
		if err := checkTransferFeeConfig(p); err != nil {
			return Config{}, err
		}
	}
	return Config{Address: params.Config, Data: config, TransferHookProgram: params.TransferHookProgram}, nil
}

func parametersCurve(params dynamicbondingcurve.ConfigParameters) curve {
	c := curve{start: params.SqrtStartPrice.BigInt()}
	for _, point := range params.Curve {
		c.points = append(c.points, curvePoint{point.SqrtPrice.BigInt(), point.Liquidity.BigInt()})
	}
	return c
}

func checkFixedSupply(supply dynamicbondingcurve.TokenSupplyParams, needs curveNeeds) error {
	before, after := supply.PreMigrationTokenSupply, supply.PostMigrationTokenSupply
	if after > before {
		return fmt.Errorf("%w: the supply after the migration is over the one before it", ErrInvalidParameter)
	}
	if before < needs.supplyWithBuffer || after < needs.supply {
		return fmt.Errorf("%w: the supply of %d, and %d after the migration, is under the %d and %d that the curve needs",
			ErrInvalidParameter, before, after, needs.supplyWithBuffer, needs.supply)
	}
	return nil
}

// checkTransferFeeConfig checks the settings that a config needs when one of its
// tokens has a transfer fee.
func checkTransferFeeConfig(p dynamicbondingcurve.ConfigParameters) error {
	switch {
	case p.TokenSupply == nil || p.TokenSupply.PreMigrationTokenSupply != p.TokenSupply.PostMigrationTokenSupply:
		return fmt.Errorf("%w: a transfer fee needs a token supply that stays the same", ErrInvalidParameter)
	case p.LockedVesting != (dynamicbondingcurve.LockedVestingParams{}):
		return fmt.Errorf("%w: a transfer fee does not go with a locked vesting", ErrInvalidParameter)
	case MigrationFeeOption(p.MigrationFeeOption) != MigrationFeeOptionCustomizable:
		return fmt.Errorf("%w: a transfer fee needs a customizable migration fee option", ErrInvalidParameter)
	case MigratedCollectFeeMode(p.MigratedPoolFee.CollectFeeMode) != MigratedCollectFeeModeCompounding:
		return fmt.Errorf("%w: a transfer fee needs a compounding migrated pool", ErrInvalidParameter)
	}
	return nil
}

func poolFeesConfig(fees dynamicbondingcurve.PoolFeeParameters) dynamicbondingcurve.PoolFeesConfig {
	config := dynamicbondingcurve.PoolFeesConfig{BaseFee: dynamicbondingcurve.BaseFeeConfig{
		CliffFeeNumerator: fees.BaseFee.CliffFeeNumerator,
		FirstFactor:       fees.BaseFee.FirstFactor,
		SecondFactor:      fees.BaseFee.SecondFactor,
		ThirdFactor:       fees.BaseFee.ThirdFactor,
		BaseFeeMode:       fees.BaseFee.BaseFeeMode,
	}}
	if fee := fees.DynamicFee; fee != nil {
		config.DynamicFee = dynamicbondingcurve.DynamicFeeConfig{
			Initialized:              1,
			MaxVolatilityAccumulator: fee.MaxVolatilityAccumulator,
			VariableFeeControl:       fee.VariableFeeControl,
			BinStep:                  fee.BinStep,
			FilterPeriod:             fee.FilterPeriod,
			DecayPeriod:              fee.DecayPeriod,
			ReductionFactor:          fee.ReductionFactor,
			BinStepU128:              fee.BinStepU128,
		}
	}
	return config
}

func liquidityVestingInfo(vesting dynamicbondingcurve.LiquidityVestingInfoParams) dynamicbondingcurve.LiquidityVestingInfo {
	if vesting == (dynamicbondingcurve.LiquidityVestingInfoParams{}) {
		return dynamicbondingcurve.LiquidityVestingInfo{}
	}
	return dynamicbondingcurve.LiquidityVestingInfo{
		IsInitialized:                  1,
		VestingPercentage:              vesting.VestingPercentage,
		BpsPerPeriod:                   vesting.BpsPerPeriod,
		NumberOfPeriods:                vesting.NumberOfPeriods,
		Frequency:                      vesting.Frequency,
		CliffDurationFromMigrationTime: vesting.CliffDurationFromMigrationTime,
	}
}

func lockedVestingConfig(vesting dynamicbondingcurve.LockedVestingParams) dynamicbondingcurve.LockedVestingConfig {
	return dynamicbondingcurve.LockedVestingConfig{
		AmountPerPeriod:                vesting.AmountPerPeriod,
		CliffDurationFromMigrationTime: vesting.CliffDurationFromMigrationTime,
		Frequency:                      vesting.Frequency,
		NumberOfPeriod:                 vesting.NumberOfPeriod,
		CliffUnlockAmount:              vesting.CliffUnlockAmount,
	}
}

func lockedVestingParams(vesting dynamicbondingcurve.LockedVestingConfig) dynamicbondingcurve.LockedVestingParams {
	return dynamicbondingcurve.LockedVestingParams{
		AmountPerPeriod:                vesting.AmountPerPeriod,
		CliffDurationFromMigrationTime: vesting.CliffDurationFromMigrationTime,
		Frequency:                      vesting.Frequency,
		NumberOfPeriod:                 vesting.NumberOfPeriod,
		CliffUnlockAmount:              vesting.CliffUnlockAmount,
	}
}

func marketCapSchedulerBytes(params dynamicbondingcurve.MigratedPoolMarketCapFeeSchedulerParams) [16]uint8 {
	var data [16]uint8
	binary.LittleEndian.PutUint16(data[0:], params.NumberOfPeriod)
	binary.LittleEndian.PutUint16(data[2:], params.SqrtPriceStepBps)
	binary.LittleEndian.PutUint32(data[4:], params.SchedulerExpirationDuration)
	binary.LittleEndian.PutUint64(data[8:], params.ReductionFactor)
	return data
}

// quoteMint is what has to be known of the quote mint of a new config or pool.
type quoteMint struct {
	address, program solana.PublicKey
	// badge is the account that allows a mint with extensions that the program
	// does not take from everyone. It is zero for a mint without one.
	badge solana.PublicKey
	// transferFee is that of the current epoch. hasTransferFee is also set when
	// there can be one later.
	transferFee    token2022.TransferFee
	hasTransferFee bool
}

func (c *Client) fetchQuoteMint(ctx context.Context, address solana.PublicKey) (quoteMint, error) {
	if address == wrappedSolToken2022 {
		return quoteMint{}, fmt.Errorf("%w: configs cannot have Token-2022 wrapped SOL", ErrInvalidParameter)
	}
	badgeAddress, err := FindTokenBadgeAddress(address)
	if err != nil {
		return quoteMint{}, err
	}
	accounts, err := c.fetchRaw(ctx, address, badgeAddress, solana.SysVarClockPubkey)
	if err != nil {
		return quoteMint{}, err
	}
	mint, err := decodeMint(address, accounts[0])
	if err != nil {
		return quoteMint{}, err
	}
	quote := quoteMint{address: address, program: accounts[0].Owner}
	if badge := accounts[1]; !isEmpty(badge) && badge.Owner == dynamicbondingcurve.ProgramID {
		quote.badge = badgeAddress
	}
	fee := mint.TransferFeeConfig
	if fee == nil {
		return quote, nil
	}
	clock, err := decodeClock(accounts[2])
	if err != nil {
		return quoteMint{}, err
	}
	quote.transferFee = fee.GetEpochFee(clock.Epoch)
	quote.hasTransferFee = !fee.TransferFeeConfigAuthority.IsNone() || charges(quote.transferFee) || charges(fee.NewerTransferFee)
	return quote, nil
}

func charges(fee token2022.TransferFee) bool {
	return fee.TransferFeeBasisPoints != 0 && fee.MaximumFee != 0
}

func (q quoteMint) tokenFlag() uint8 {
	if q.program == solana.Token2022ProgramID {
		return uint8(TokenTypeToken2022)
	}
	return uint8(TokenTypeSPL)
}

func (q quoteMint) badgeAccounts() solana.AccountMetaSlice {
	if q.badge.IsZero() {
		return nil
	}
	return solana.AccountMetaSlice{solana.Meta(q.badge)}
}
