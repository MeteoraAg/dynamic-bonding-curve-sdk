package dbc

import (
	"fmt"
	"math/big"

	token2022 "github.com/gagliardetto/solana-go/programs/token-2022"

	"github.com/MeteoraAg/dynamic-bonding-curve-sdk/go/dynamicbondingcurve"
)

const (
	// protocolMigrationFeeBps is the protocol's share of what a pool migrates.
	protocolMigrationFeeBps = 20
	// swapBufferPercent is how much more base than the swaps need a pool starts
	// with, for the swap that completes the curve.
	swapBufferPercent = 25
)

// compoundingDeadLiquidity stays in a compounding DAMM v2 pool forever.
var compoundingDeadLiquidity = new(big.Int).Lsh(big.NewInt(100), 64)

// MigrationAmounts is how the migration of a pool divides its tokens.
type MigrationAmounts struct {
	// Pool arrives in the migrated pool, which can round a little of it off.
	Pool Amounts
	// Protocol is the protocol's share of the migrated liquidity. A transfer fee
	// on one token keeps some of the other out of the pool, which adds to it.
	Protocol Amounts
	// PartnerFee and CreatorFee are their parts of the migration fee, in the
	// quote token.
	PartnerFee, CreatorFee uint64
}

// ConfigMigrationAmounts returns how the pools of a config divide their tokens
// on migration to DAMM v2. quoteFee comes from [Client.FetchQuoteTransferFee]. It
// can be nil for an SPL Token quote mint.
func ConfigMigrationAmounts(config dynamicbondingcurve.PoolConfigState, quoteFee *token2022.TransferFee) (MigrationAmounts, error) {
	base, quote := config.MigrationBaseThreshold, migrationQuoteAmount(config.MigrationQuoteThreshold, config.MigrationFeePercentage)
	fee := config.MigrationQuoteThreshold - quote
	amounts := MigrationAmounts{
		Protocol:   Amounts{Base: protocolShare(base), Quote: protocolShare(quote)},
		CreatorFee: percentOf(fee, config.CreatorMigrationFeePercentage),
	}
	amounts.PartnerFee = fee - amounts.CreatorFee
	isCompounding := MigratedCollectFeeMode(config.MigratedCollectFeeMode) == MigratedCollectFeeModeCompounding
	if !isCompounding {
		sqrtPrice := config.MigrationSqrtPrice.BigInt()
		liquidity := liquidityOfQuote(bigU64(amounts.Protocol.Quote), minSqrtPrice, sqrtPrice)
		amounts.Protocol.Base = baseBetween(sqrtPrice, maxSqrtPrice, liquidity, roundDown).Uint64()
	}
	amounts.Pool = Amounts{Base: base - amounts.Protocol.Base, Quote: quote - amounts.Protocol.Quote}
	if !isCompounding {
		return amounts, nil
	}

	feeOfBase := baseTransferFee(config)
	feeOfQuote, err := quoteTransferFee(config, quoteFee)
	if err != nil {
		return MigrationAmounts{}, err
	}
	available := amounts.Pool
	if amounts.Pool.Base, amounts.Pool.Quote, err = compoundingDeposit(available.Base, available.Quote, feeOfBase, feeOfQuote); err != nil {
		return MigrationAmounts{}, err
	}
	sentBase, err := includeTransferFee(feeOfBase, amounts.Pool.Base)
	if err != nil {
		return MigrationAmounts{}, err
	}
	sentQuote, err := includeTransferFee(feeOfQuote, amounts.Pool.Quote)
	if err != nil {
		return MigrationAmounts{}, err
	}
	amounts.Protocol.Base += available.Base - min(sentBase, available.Base)
	amounts.Protocol.Quote += available.Quote - min(sentQuote, available.Quote)
	return amounts, nil
}

// SupplySplit is how a config uses the supply of a base token.
type SupplySplit struct {
	// Curve is sold before the migration.
	Curve uint64
	// Migration goes into the migrated pool and to the protocol.
	Migration     uint64
	LockedVesting uint64
	// Leftover is the rest. After the migration it goes to the leftover receiver,
	// or is burnt when the supply is not fixed.
	Leftover uint64
}

// ConfigSupplySplit returns how the pools of a config use the supply of their
// base token.
func ConfigSupplySplit(config dynamicbondingcurve.PoolConfigState) (SupplySplit, error) {
	supply, err := initialBaseSupply(config)
	if err != nil {
		return SupplySplit{}, err
	}
	locked, err := LockedVestingTotal(lockedVestingParams(config.LockedVestingConfig))
	if err != nil {
		return SupplySplit{}, err
	}
	return SupplySplit{
		Curve:         config.SwapBaseAmount,
		Migration:     config.MigrationBaseThreshold,
		LockedVesting: locked,
		Leftover:      supply - config.SwapBaseAmount - config.MigrationBaseThreshold - locked,
	}, nil
}

// QuotePerCurvePoint returns how much of the migration quote threshold each
// point of a config's curve takes in.
func QuotePerCurvePoint(config dynamicbondingcurve.PoolConfigState) ([]uint64, error) {
	split, _, err := configCurve(config).split(config.MigrationQuoteThreshold)
	if err != nil {
		return nil, err
	}
	amounts := make([]uint64, len(split))
	for i, amount := range split {
		amounts[i] = amount.Uint64()
	}
	return amounts, nil
}

// curveNeeds is what the curve of a new config needs to sell and to migrate.
type curveNeeds struct {
	migrationSqrtPrice *big.Int
	// swapBase leaves the pool while it takes in the migration quote threshold.
	swapBase                      uint64
	migrationBase, migrationQuote uint64
	// supply is swapBase, migrationBase and the locked vesting. A pool starts
	// with a buffer on top, for the swap that completes the curve.
	supply, supplyWithBuffer uint64
}

func newCurveNeeds(p dynamicbondingcurve.ConfigParameters) (curveNeeds, error) {
	c := parametersCurve(p)
	_, migrationSqrtPrice, err := c.split(p.MigrationQuoteThreshold)
	if err != nil {
		return curveNeeds{}, fmt.Errorf("%w: the curve holds less than the migration quote threshold of %d", ErrInvalidParameter, p.MigrationQuoteThreshold)
	}
	needs := curveNeeds{
		migrationSqrtPrice: migrationSqrtPrice,
		migrationQuote:     migrationQuoteAmount(p.MigrationQuoteThreshold, p.MigrationFee.FeePercentage),
	}
	if needs.swapBase, err = toU64(c.baseSold(migrationSqrtPrice)); err != nil {
		return curveNeeds{}, fmt.Errorf("base tokens of the curve: %w", err)
	}
	swapBaseWithBuffer, err := c.swapBaseWithBuffer(needs.swapBase)
	if err != nil {
		return curveNeeds{}, fmt.Errorf("base tokens of the curve: %w", err)
	}
	mode := MigratedCollectFeeMode(p.MigratedPoolFee.CollectFeeMode)
	if needs.migrationBase, err = migrationBaseAmount(needs.migrationQuote, migrationSqrtPrice, mode); err != nil {
		return curveNeeds{}, fmt.Errorf("base tokens of the migration: %w", err)
	}
	if needs.supply, err = baseSupply(needs.swapBase, needs.migrationBase, p.LockedVesting); err != nil {
		return curveNeeds{}, fmt.Errorf("base token supply: %w", err)
	}
	if needs.supplyWithBuffer, err = baseSupply(swapBaseWithBuffer, needs.migrationBase, p.LockedVesting); err != nil {
		return curveNeeds{}, fmt.Errorf("base token supply: %w", err)
	}
	return needs, nil
}

// migrationQuoteAmount returns what is left of the migration quote threshold
// after the migration fee.
func migrationQuoteAmount(threshold uint64, feePercentage uint8) uint64 {
	return mulDiv(bigU64(threshold), big.NewInt(100-int64(feePercentage)), big.NewInt(100), roundUp).Uint64()
}

// migrationBaseAmount returns the base tokens that go into the migrated pool
// with quoteAmount.
func migrationBaseAmount(quoteAmount uint64, sqrtPrice *big.Int, mode MigratedCollectFeeMode) (uint64, error) {
	quote := bigU64(quoteAmount)
	if mode == MigratedCollectFeeModeCompounding {
		return toU64(div(quote.Lsh(quote, 128), new(big.Int).Mul(sqrtPrice, sqrtPrice), roundUp))
	}
	if sqrtPrice.Cmp(minSqrtPrice) <= 0 {
		return 0, ErrMathOverflow
	}
	return toU64(baseBetween(sqrtPrice, maxSqrtPrice, liquidityOfQuote(quote, minSqrtPrice, sqrtPrice), roundUp))
}

// liquidityOfQuote returns the liquidity that holds amount quote tokens between
// two prices.
func liquidityOfQuote(amount, lower, upper *big.Int) *big.Int {
	return mulDiv(amount, oneQ128, new(big.Int).Sub(upper, lower), roundDown)
}

// checkCompoundingDeposit checks that a compounding pool can start with what is
// left of the migrated amounts after the protocol's and the transfer fees.
func checkCompoundingDeposit(needs curveNeeds, baseFee, quoteFee token2022.TransferFee) error {
	base, quote := needs.migrationBase, needs.migrationQuote
	base, quote = base-protocolShare(base), quote-protocolShare(quote)
	depositBase, depositQuote, err := compoundingDeposit(base, quote, baseFee, quoteFee)
	if err != nil {
		return err
	}
	if depositBase == 0 || depositQuote == 0 {
		return fmt.Errorf("%w: the migration deposits nothing", ErrInvalidParameter)
	}
	shifted := new(big.Int).Lsh(bigU64(depositQuote), 128)
	sqrtPrice := div(shifted, bigU64(depositBase), roundUp)
	sqrtPrice.Sqrt(sqrtPrice)
	if sqrtPrice.Cmp(minSqrtPrice) < 0 || sqrtPrice.Cmp(maxSqrtPrice) > 0 {
		return fmt.Errorf("%w: the migrated pool starts at sqrt price %s", ErrInvalidParameter, sqrtPrice)
	}
	liquidity := shifted.Quo(shifted, bigU64(depositBase))
	liquidity.Mul(liquidity.Sqrt(liquidity), bigU64(depositBase))
	if liquidity.Cmp(compoundingDeadLiquidity) <= 0 {
		return fmt.Errorf("%w: the migrated pool has too little liquidity", ErrInvalidParameter)
	}
	gap := new(big.Int).Sub(sqrtPrice, needs.migrationSqrtPrice)
	highest := sqrtPrice
	if gap.Sign() < 0 {
		gap, highest = gap.Neg(gap), needs.migrationSqrtPrice
	}
	if gap.Mul(gap, big.NewInt(100)).Cmp(highest) > 0 {
		return fmt.Errorf("%w: the migrated pool starts over 1%% away from the migration price", ErrInvalidParameter)
	}
	return nil
}

func protocolShare(amount uint64) uint64 {
	return mulDiv(bigU64(amount), big.NewInt(protocolMigrationFeeBps), big.NewInt(BasisPointMax), roundDown).Uint64()
}

// compoundingDeposit returns what of base and quote goes into a compounding
// pool. A transfer fee takes from one side, so the other is cut by the same
// share to keep the price.
func compoundingDeposit(base, quote uint64, baseFee, quoteFee token2022.TransferFee) (depositBase, depositQuote uint64, err error) {
	if depositBase, err = baseFee.CalculatePostFeeAmount(base); err != nil {
		return 0, 0, err
	}
	if depositQuote, err = quoteFee.CalculatePostFeeAmount(quote); err != nil {
		return 0, 0, err
	}
	if depositBase == base && depositQuote == quote {
		return base, quote, nil
	}
	baseShare := new(big.Int).Mul(bigU64(depositBase), bigU64(quote))
	quoteShare := new(big.Int).Mul(bigU64(depositQuote), bigU64(base))
	if baseShare.Cmp(quoteShare) <= 0 {
		depositQuote, err = mulDivU64(quote, depositBase, base, roundDown)
	} else {
		depositBase, err = mulDivU64(base, depositQuote, quote, roundUp)
	}
	return depositBase, depositQuote, err
}

// swapBaseWithBuffer returns the base tokens a pool starts with for its swaps:
// those that bring it to the migration price and a buffer, but no more than the
// curve can sell.
func (c curve) swapBaseWithBuffer(swapBase uint64) (uint64, error) {
	buffered := bigU64(swapBase)
	buffered.Add(buffered, mulDiv(buffered, big.NewInt(swapBufferPercent), big.NewInt(100), roundDown))
	return toU64(minBig(buffered, c.baseSold(maxSqrtPrice)))
}

// baseSupply returns the base tokens for the swaps, the migration and the locked
// vesting.
func baseSupply(swapBase, migrationBase uint64, vesting dynamicbondingcurve.LockedVestingParams) (uint64, error) {
	locked, err := LockedVestingTotal(vesting)
	if err != nil {
		return 0, err
	}
	supply, err := addU64(swapBase, migrationBase)
	if err != nil {
		return 0, err
	}
	return addU64(supply, locked)
}
