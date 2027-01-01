package dbc

import (
	"fmt"
	"math/big"

	"github.com/gagliardetto/solana-go"

	"github.com/MeteoraAg/dynamic-bonding-curve-sdk/go/dynamicbondingcurve"
)

// validateConfig checks the parameters of a config one by one. What they add up
// to is checked in newConfig.
func validateConfig(params CreateConfigParams) error {
	p := params.Parameters
	if err := validatePoolFees(p.PoolFees); err != nil {
		return err
	}
	switch {
	case CollectFeeMode(p.CollectFeeMode) > CollectFeeModeOutputToken:
		return fmt.Errorf("%w: unknown collect fee mode %d", ErrInvalidParameter, p.CollectFeeMode)
	case ActivationType(p.ActivationType) > ActivationTypeTimestamp:
		return fmt.Errorf("%w: unknown activation type %d", ErrInvalidParameter, p.ActivationType)
	case TokenType(p.TokenType) > TokenTypeToken2022:
		return fmt.Errorf("%w: unknown token type %d", ErrInvalidParameter, p.TokenType)
	case p.TokenDecimal < minTokenDecimals || p.TokenDecimal > maxTokenDecimals:
		return fmt.Errorf("%w: the base token has %d decimals, outside %d to %d", ErrInvalidParameter, p.TokenDecimal, minTokenDecimals, maxTokenDecimals)
	case MigrationOption(p.MigrationOption) != MigrationOptionDammV2:
		return fmt.Errorf("%w: new pools only migrate to DAMM v2", ErrInvalidParameter)
	case p.CreatorTradingFeePercentage > 100:
		return fmt.Errorf("%w: the creator's share of the trading fee is %d%%", ErrInvalidParameter, p.CreatorTradingFeePercentage)
	case p.PoolCreationFee != 0 && (p.PoolCreationFee < minPoolCreationFee || p.PoolCreationFee > maxPoolCreationFee):
		return fmt.Errorf("%w: pool creation fee of %d lamports is outside %d to %d", ErrInvalidParameter, p.PoolCreationFee, minPoolCreationFee, maxPoolCreationFee)
	case p.MigrationFee.FeePercentage > maxMigrationFeePercentage:
		return fmt.Errorf("%w: migration fee of %d%% is over %d%%", ErrInvalidParameter, p.MigrationFee.FeePercentage, maxMigrationFeePercentage)
	case p.MigrationFee.CreatorFeePercentage > 100 || p.MigrationFee.FeePercentage == 0 && p.MigrationFee.CreatorFeePercentage != 0:
		return fmt.Errorf("%w: the creator's share of a migration fee of %d%% is %d%%", ErrInvalidParameter, p.MigrationFee.FeePercentage, p.MigrationFee.CreatorFeePercentage)
	case p.TokenSupply != nil && params.LeftoverReceiver.IsZero():
		return fmt.Errorf("%w: a fixed token supply needs a leftover receiver", ErrInvalidParameter)
	}
	if err := validateTokenOwners(params); err != nil {
		return err
	}
	if err := validateMigratedPoolFee(p); err != nil {
		return err
	}
	if err := validateLiquidityShares(p); err != nil {
		return err
	}
	if err := validateLockedVesting(p.LockedVesting); err != nil {
		return err
	}
	return validateCurve(p)
}

func validatePoolFees(fees dynamicbondingcurve.PoolFeeParameters) error {
	base := fees.BaseFee
	fee := BaseFee{
		Mode:              BaseFeeMode(base.BaseFeeMode),
		CliffFeeNumerator: base.CliffFeeNumerator,
		NumberOfPeriod:    base.FirstFactor,
		PeriodFrequency:   base.SecondFactor,
		ReductionFactor:   base.ThirdFactor,
	}
	if err := fee.validate(); err != nil {
		return err
	}
	return validateDynamicFee(fees.DynamicFee)
}

// validate checks the base fee of a new config.
func (f BaseFee) validate() error {
	if f.Mode > BaseFeeModeFeeSchedulerExponential {
		return fmt.Errorf("%w: new configs cannot have base fee mode %d", ErrInvalidParameter, f.Mode)
	}
	isFixed := f.NumberOfPeriod == 0 && f.PeriodFrequency == 0 && f.ReductionFactor == 0
	isSchedule := f.NumberOfPeriod != 0 && f.PeriodFrequency != 0 && f.ReductionFactor != 0
	if !isFixed && !isSchedule {
		return fmt.Errorf("%w: a fee scheduler needs periods, their length and a reduction", ErrInvalidParameter)
	}
	return f.validateRange(MinFeeNumerator)
}

func (f BaseFee) validateRange(minNumerator uint64) error {
	lowest, err := f.MinNumerator()
	if err != nil {
		return fmt.Errorf("%w: the base fee drops below 0", ErrInvalidParameter)
	}
	if lowest < minNumerator || f.CliffFeeNumerator > MaxFeeNumerator {
		return fmt.Errorf("%w: the base fee goes from %d to %d, outside %d to %d",
			ErrInvalidParameter, f.CliffFeeNumerator, lowest, MaxFeeNumerator, minNumerator)
	}
	return nil
}

func validateDynamicFee(fee *dynamicbondingcurve.DynamicFeeParameters) error {
	if fee == nil {
		return nil
	}
	const maxU24 = 1<<24 - 1
	switch {
	case fee.BinStep != dynamicFeeBinStep || fee.BinStepU128.BigInt().Cmp(big.NewInt(dynamicFeeBinStepQ64)) != 0:
		return fmt.Errorf("%w: the bin step of a dynamic fee is 1 bps", ErrInvalidParameter)
	case fee.FilterPeriod >= fee.DecayPeriod:
		return fmt.Errorf("%w: the filter period of a dynamic fee is not below its decay period", ErrInvalidParameter)
	case fee.ReductionFactor > BasisPointMax:
		return fmt.Errorf("%w: dynamic fee reduction of %d bps is over 100%%", ErrInvalidParameter, fee.ReductionFactor)
	case fee.VariableFeeControl > maxU24 || fee.MaxVolatilityAccumulator > maxU24:
		return fmt.Errorf("%w: the dynamic fee is over its limit", ErrInvalidParameter)
	}
	return nil
}

// validateTokenOwners checks the authorities, the transfer fee and the transfer
// hook of the base tokens.
func validateTokenOwners(params CreateConfigParams) error {
	isToken2022 := TokenType(params.Parameters.TokenType) == TokenTypeToken2022
	hasHook := !params.TransferHookProgram.IsZero()
	authority := TokenAuthority(params.Parameters.TokenUpdateAuthority)
	if authority > TokenAuthorityPartnerUpdateAndMint {
		return fmt.Errorf("%w: unknown token authority %d", ErrInvalidParameter, authority)
	}
	if !hasHook && authority > TokenAuthorityPartnerUpdate {
		return fmt.Errorf("%w: a mint authority needs a transfer hook", ErrInvalidParameter)
	}
	partnerAuthority := authority == TokenAuthorityPartnerUpdate || authority == TokenAuthorityPartnerUpdateAndMint
	if isToken2022 && partnerAuthority && params.FeeClaimer.IsZero() {
		return fmt.Errorf("%w: a partner token authority needs a fee claimer", ErrInvalidParameter)
	}

	if (hasHook || params.TransferFee != nil) && !isToken2022 {
		return fmt.Errorf("%w: a transfer fee or hook needs a Token-2022 base token", ErrInvalidParameter)
	}
	switch params.TransferHookProgram {
	case dynamicbondingcurve.ProgramID, solana.TokenProgramID, solana.Token2022ProgramID:
		return fmt.Errorf("%w: %s cannot be a transfer hook", ErrInvalidParameter, params.TransferHookProgram)
	}
	if params.TransferFee == nil {
		return nil
	}
	fee := *params.TransferFee
	withheld := TransferFeeWithheldAuthority(fee.WithheldAuthority)
	migrated := MigratedTransferFeeAuthority(fee.MigratedTransferFeeAuthorityOption)
	switch {
	case fee.TransferFeeBasisPoints > maxTransferFeeBps:
		return fmt.Errorf("%w: transfer fee of %d bps is over %d", ErrInvalidParameter, fee.TransferFeeBasisPoints, maxTransferFeeBps)
	case withheld > TransferFeeWithheldAuthorityCreator || migrated > MigratedTransferFeeAuthorityPartner:
		return fmt.Errorf("%w: unknown transfer fee authority %d or %d", ErrInvalidParameter, withheld, migrated)
	case fee.TransferFeeBasisPoints == 0 && migrated <= MigratedTransferFeeAuthorityRevokeZeroFee:
		return fmt.Errorf("%w: a transfer fee of 0 needs someone who can change it", ErrInvalidParameter)
	case params.FeeClaimer.IsZero() && (withheld == TransferFeeWithheldAuthorityPartner || migrated == MigratedTransferFeeAuthorityPartner):
		return fmt.Errorf("%w: a partner transfer fee authority needs a fee claimer", ErrInvalidParameter)
	}
	return nil
}

// validateMigratedPoolFee checks the fees of the migrated pool, which a config
// can only set with the customizable option.
func validateMigratedPoolFee(p dynamicbondingcurve.ConfigParameters) error {
	fee, scheduler := p.MigratedPoolFee, p.MigratedPoolMarketCapFeeSchedulerParams
	noScheduler := scheduler == (dynamicbondingcurve.MigratedPoolMarketCapFeeSchedulerParams{})
	switch option := MigrationFeeOption(p.MigrationFeeOption); {
	case option > MigrationFeeOptionCustomizable:
		return fmt.Errorf("%w: unknown migration fee option %d", ErrInvalidParameter, option)
	case option < MigrationFeeOptionCustomizable:
		if fee != (dynamicbondingcurve.MigratedPoolFee{}) || p.CompoundingFeeBps != 0 || p.MigratedPoolBaseFeeMode != 0 || !noScheduler {
			return fmt.Errorf("%w: migrated pool fees need a customizable migration fee option", ErrInvalidParameter)
		}
		return nil
	}

	mode := MigratedCollectFeeMode(fee.CollectFeeMode)
	switch {
	case fee.PoolFeeBps < minMigratedPoolFeeBps || fee.PoolFeeBps > maxMigratedPoolFeeBps:
		return fmt.Errorf("%w: migrated pool fee of %d bps is outside %d to %d", ErrInvalidParameter, fee.PoolFeeBps, minMigratedPoolFeeBps, maxMigratedPoolFeeBps)
	case mode > MigratedCollectFeeModeCompounding:
		return fmt.Errorf("%w: unknown migrated collect fee mode %d", ErrInvalidParameter, mode)
	case mode != MigratedCollectFeeModeCompounding && p.CompoundingFeeBps != 0:
		return fmt.Errorf("%w: only a compounding pool has a compounding fee", ErrInvalidParameter)
	case p.CompoundingFeeBps > BasisPointMax:
		return fmt.Errorf("%w: compounding fee of %d bps is over 100%%", ErrInvalidParameter, p.CompoundingFeeBps)
	case fee.DynamicFee > 1:
		return fmt.Errorf("%w: unknown migrated dynamic fee %d", ErrInvalidParameter, fee.DynamicFee)
	}

	base := BaseFee{
		CliffFeeNumerator: uint64(fee.PoolFeeBps) * (FeeDenominator / BasisPointMax),
		NumberOfPeriod:    scheduler.NumberOfPeriod,
		ReductionFactor:   scheduler.ReductionFactor,
	}
	switch baseMode := MigratedBaseFeeMode(p.MigratedPoolBaseFeeMode); baseMode {
	case MigratedBaseFeeModeFixed, migratedBaseFeeModeFixedExponential:
		if !noScheduler {
			return fmt.Errorf("%w: a fixed migrated pool fee has no scheduler", ErrInvalidParameter)
		}
		return nil
	case MigratedBaseFeeModeMarketCapSchedulerLinear:
		base.Mode = BaseFeeModeFeeSchedulerLinear
	case MigratedBaseFeeModeMarketCapSchedulerExponential:
		base.Mode = BaseFeeModeFeeSchedulerExponential
	default:
		return fmt.Errorf("%w: unknown migrated base fee mode %d", ErrInvalidParameter, baseMode)
	}
	if scheduler.NumberOfPeriod == 0 || scheduler.SqrtPriceStepBps == 0 || scheduler.SchedulerExpirationDuration == 0 || scheduler.ReductionFactor == 0 {
		return fmt.Errorf("%w: a market cap scheduler needs periods, a price step, an expiration and a reduction", ErrInvalidParameter)
	}
	return base.validateRange(minMigratedFeeNumerator)
}

// validateLiquidityShares checks who gets the migrated liquidity, and that
// enough of it is locked.
func validateLiquidityShares(p dynamicbondingcurve.ConfigParameters) error {
	total := 0
	for _, share := range []uint8{
		p.PartnerLiquidityPercentage,
		p.PartnerPermanentLockedLiquidityPercentage,
		p.PartnerLiquidityVestingInfo.VestingPercentage,
		p.CreatorLiquidityPercentage,
		p.CreatorPermanentLockedLiquidityPercentage,
		p.CreatorLiquidityVestingInfo.VestingPercentage,
	} {
		total += int(share)
	}
	if total != 100 {
		return fmt.Errorf("%w: the shares of the migrated liquidity add up to %d%%", ErrInvalidParameter, total)
	}
	if err := validateLiquidityVesting(p.PartnerLiquidityVestingInfo); err != nil {
		return fmt.Errorf("partner: %w", err)
	}
	if err := validateLiquidityVesting(p.CreatorLiquidityVestingInfo); err != nil {
		return fmt.Errorf("creator: %w", err)
	}
	if locked := LockedLiquidityBps(p, secondsPerDay); locked < minLockedBps {
		return fmt.Errorf("%w: %d bps of the migrated liquidity is locked after a day, under %d", ErrInvalidParameter, locked, minLockedBps)
	}
	return nil
}

func validateCurve(p dynamicbondingcurve.ConfigParameters) error {
	if p.MigrationQuoteThreshold == 0 {
		return fmt.Errorf("%w: migration quote threshold is 0", ErrInvalidParameter)
	}
	if len(p.Curve) == 0 || len(p.Curve) > MaxCurvePoints {
		return fmt.Errorf("%w: the curve has %d points, outside 1 to %d", ErrInvalidParameter, len(p.Curve), MaxCurvePoints)
	}
	c := parametersCurve(p)
	if c.start.Cmp(minSqrtPrice) < 0 {
		return fmt.Errorf("%w: the curve starts at sqrt price %s, under %s", ErrInvalidParameter, c.start, minSqrtPrice)
	}
	previous := c.start
	for i, point := range c.points {
		if point.sqrtPrice.Cmp(previous) <= 0 || point.liquidity.Sign() == 0 {
			return fmt.Errorf("%w: point %d of the curve needs liquidity and a higher price than the one before it", ErrInvalidParameter, i)
		}
		previous = point.sqrtPrice
	}
	if previous.Cmp(maxSqrtPrice) > 0 {
		return fmt.Errorf("%w: the curve ends at sqrt price %s, over %s", ErrInvalidParameter, previous, maxSqrtPrice)
	}
	return nil
}
