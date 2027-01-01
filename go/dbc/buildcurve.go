package dbc

import (
	"errors"
	"fmt"
	"math"
	"math/big"
	"slices"

	"github.com/MeteoraAg/dynamic-bonding-curve-sdk/go/dynamicbondingcurve"
)

// CurveSettings are the settings of a config that do not depend on the shape of
// its curve. Every BuildCurve function takes them and returns the parameters
// for [Client.CreateConfig].
type CurveSettings struct {
	// ActivationType is the unit of the fee schedule.
	ActivationType ActivationType
	Token          TokenSettings
	Fees           FeeSettings
	Migration      MigrationSettings
	// Partner and Creator are their shares of the migrated liquidity, which add
	// up to 100%. A tenth of the liquidity has to be locked for a day or more.
	Partner, Creator LiquidityShare
}

// TokenSettings describe the base tokens of a config. Amounts are in the
// smallest unit.
type TokenSettings struct {
	Type TokenType
	// Decimals is from 6 to 9.
	Decimals    uint8
	TotalSupply uint64
	// Leftover is the part of the supply that neither the curve nor the
	// migration uses. It goes to the leftover receiver after the migration.
	Leftover  uint64
	Authority TokenAuthority
	// LockedVesting is the part of the supply that unlocks for the creator after
	// the migration, from [NewLockedVesting]. Optional.
	LockedVesting dynamicbondingcurve.LockedVestingParams
}

// FeeSettings are the fees of the pools of a config.
type FeeSettings struct {
	// BaseFee comes from [FixedBaseFee] or [FeeSchedulerBaseFee].
	BaseFee BaseFee
	// DynamicFee comes from [NewDynamicFee]. Optional.
	DynamicFee     *dynamicbondingcurve.DynamicFeeParameters
	CollectFeeMode CollectFeeMode
	// CreatorPercentage is the creator's share of what the protocol leaves of
	// the trading fees. The rest is for the partner.
	CreatorPercentage uint8
	// PoolCreationFee is what the creation of a pool costs, in lamports. It is 0
	// or from 0.001 to 100 SOL.
	PoolCreationFee uint64
	// FirstSwapWithMinFee charges the first swap of a pool the lowest fee of the
	// schedule, if it is in the transaction that creates the pool.
	FirstSwapWithMinFee bool
}

// MigrationSettings are how the pools of a config migrate to DAMM v2.
type MigrationSettings struct {
	FeeOption MigrationFeeOption
	// PoolFee is for [MigrationFeeOptionCustomizable].
	PoolFee MigratedPoolFee
	// FeePercentage is the share of the migration quote threshold that the
	// partner and the creator take, up to 99. CreatorFeePercentage is the
	// creator's share of it.
	FeePercentage, CreatorFeePercentage uint8
}

// LiquidityShare is a party's share of the migrated liquidity, as percentages of
// all of it.
type LiquidityShare struct {
	// UnlockedPercentage can be withdrawn right after the migration.
	UnlockedPercentage uint8
	// PermanentLockedPercentage only earns fees.
	PermanentLockedPercentage uint8
	// Vesting comes from [NewLiquidityVesting]. Optional.
	Vesting dynamicbondingcurve.LiquidityVestingInfoParams
}

// BuildCurve returns a config with a single price range that sells its tokens
// for migrationQuoteThreshold, in the smallest unit of the quote token.
// percentageSupplyOnMigration is the share of the supply that goes into the
// migrated pool, which sets the migration price.
func BuildCurve(settings CurveSettings, percentageSupplyOnMigration float64, migrationQuoteThreshold uint64) (dynamicbondingcurve.ConfigParameters, error) {
	b, err := newCurveBuilder(settings)
	if err != nil {
		return dynamicbondingcurve.ConfigParameters{}, err
	}
	supplyOnMigration, err := b.shareOfSupply(percentageSupplyOnMigration)
	if err != nil {
		return dynamicbondingcurve.ConfigParameters{}, err
	}
	return b.singleRange(supplyOnMigration, migrationQuoteThreshold)
}

// BuildCurveWithMarketCap returns a config with a single price range between the
// prices of two market caps, in the smallest unit of the quote token.
func BuildCurveWithMarketCap(settings CurveSettings, initialMarketCap, migrationMarketCap uint64) (dynamicbondingcurve.ConfigParameters, error) {
	b, err := newCurveBuilder(settings)
	if err != nil {
		return dynamicbondingcurve.ConfigParameters{}, err
	}
	supplyOnMigration, err := b.supplyOnMigration(initialMarketCap, migrationMarketCap)
	if err != nil {
		return dynamicbondingcurve.ConfigParameters{}, err
	}
	threshold, err := b.threshold(migrationMarketCap, supplyOnMigration)
	if err != nil {
		return dynamicbondingcurve.ConfigParameters{}, err
	}
	return b.singleRange(supplyOnMigration, threshold)
}

// BuildCurveWithTwoSegments returns a config with two price ranges between the
// prices of two market caps, in the smallest unit of the quote token. It picks
// the price between them so that percentageSupplyOnMigration of the supply goes
// into the migrated pool.
func BuildCurveWithTwoSegments(settings CurveSettings, initialMarketCap, migrationMarketCap uint64, percentageSupplyOnMigration float64) (dynamicbondingcurve.ConfigParameters, error) {
	return twoRanges(settings, initialMarketCap, migrationMarketCap, percentageSupplyOnMigration, func(start, end *big.Int) []*big.Int {
		// The means that weigh the start by 3/4, 1/4 and 1/2.
		middle := new(big.Int).Mul(start, end)
		middle.Sqrt(middle)
		lower, upper := new(big.Int).Mul(start, middle), new(big.Int).Mul(middle, end)
		return []*big.Int{lower.Sqrt(lower), upper.Sqrt(upper), middle}
	})
}

// BuildCurveWithMidPrice is [BuildCurveWithTwoSegments] with a given price
// between the two ranges, as a sqrt price from [SqrtPriceFromPrice].
func BuildCurveWithMidPrice(settings CurveSettings, initialMarketCap, migrationMarketCap uint64, percentageSupplyOnMigration float64, midSqrtPrice *big.Int) (dynamicbondingcurve.ConfigParameters, error) {
	return twoRanges(settings, initialMarketCap, migrationMarketCap, percentageSupplyOnMigration, func(_, _ *big.Int) []*big.Int {
		return []*big.Int{midSqrtPrice}
	})
}

// BuildCurveWithLiquidityWeights returns a config with 16 price ranges between
// the prices of two market caps, in the smallest unit of the quote token. The
// prices rise by the same ratio, and the liquidity of each range is in
// proportion to its weight.
func BuildCurveWithLiquidityWeights(settings CurveSettings, initialMarketCap, migrationMarketCap uint64, weights [MaxCurvePoints]float64) (dynamicbondingcurve.ConfigParameters, error) {
	start, end, err := marketCapRange(settings.Token.TotalSupply, initialMarketCap, migrationMarketCap)
	if err != nil {
		return dynamicbondingcurve.ConfigParameters{}, err
	}
	// Price i is the 16th root of start^(16-i) * end^i.
	sqrtPrices := []*big.Int{start}
	for i := int64(1); i < MaxCurvePoints; i++ {
		sqrtPrice := new(big.Int).Exp(start, big.NewInt(MaxCurvePoints-i), nil)
		sqrtPrice.Mul(sqrtPrice, new(big.Int).Exp(end, big.NewInt(i), nil))
		for range 4 {
			sqrtPrice.Sqrt(sqrtPrice)
		}
		sqrtPrices = append(sqrtPrices, sqrtPrice)
	}
	return BuildCurveWithCustomSqrtPrices(settings, append(sqrtPrices, end), weights[:])
}

// BuildCurveWithCustomSqrtPrices returns a config with a price range between
// each two of up to 17 ascending sqrt prices, from the start to the migration
// price. The liquidity of each range is in proportion to its weight, or the same
// for all without weights.
func BuildCurveWithCustomSqrtPrices(settings CurveSettings, sqrtPrices []*big.Int, weights []float64) (dynamicbondingcurve.ConfigParameters, error) {
	none := dynamicbondingcurve.ConfigParameters{}
	b, err := newCurveBuilder(settings)
	if err != nil {
		return none, err
	}
	ranges := len(sqrtPrices) - 1
	if ranges < 1 || ranges > MaxCurvePoints {
		return none, fmt.Errorf("%w: %d prices do not make 1 to %d ranges", ErrInvalidParameter, len(sqrtPrices), MaxCurvePoints)
	}
	if weights == nil {
		weights = slices.Repeat([]float64{1}, ranges)
	}
	if len(weights) != ranges {
		return none, fmt.Errorf("%w: %d weights for %d price ranges", ErrInvalidParameter, len(weights), ranges)
	}
	liquidity := make([]*big.Rat, ranges)
	for i, weight := range weights {
		if err := checkPriceRange(sqrtPrices[i], sqrtPrices[i+1]); err != nil {
			return none, err
		}
		if !(weight > 0) || math.IsInf(weight, 0) {
			return none, fmt.Errorf("%w: weight of %g", ErrInvalidParameter, weight)
		}
		liquidity[i] = new(big.Rat).SetFloat64(weight)
	}
	return b.fit(func(supply uint64) (curve, uint64, error) {
		return b.weightedCurve(supply, sqrtPrices, liquidity)
	})
}

// PercentageSupplyOnMigration returns the share of the supply that
// [BuildCurveWithMarketCap] puts into the migrated pool.
func PercentageSupplyOnMigration(settings CurveSettings, initialMarketCap, migrationMarketCap uint64) (float64, error) {
	b, err := newCurveBuilder(settings)
	if err != nil {
		return 0, err
	}
	supply, err := b.supplyOnMigration(initialMarketCap, migrationMarketCap)
	if err != nil {
		return 0, err
	}
	percentage, _ := supply.Mul(supply, new(big.Rat).SetFrac(big.NewInt(100), bigU64(b.supply))).Float64()
	return percentage, nil
}

func twoRanges(settings CurveSettings, initialMarketCap, migrationMarketCap uint64, percentageSupplyOnMigration float64, mids func(start, end *big.Int) []*big.Int) (dynamicbondingcurve.ConfigParameters, error) {
	none := dynamicbondingcurve.ConfigParameters{}
	b, err := newCurveBuilder(settings)
	if err != nil {
		return none, err
	}
	supplyOnMigration, err := b.shareOfSupply(percentageSupplyOnMigration)
	if err != nil {
		return none, err
	}
	threshold, err := b.threshold(migrationMarketCap, supplyOnMigration)
	if err != nil {
		return none, err
	}
	start, end, err := marketCapRange(b.supply, initialMarketCap, migrationMarketCap)
	if err != nil {
		return none, err
	}
	candidates := mids(start, end)
	for _, mid := range candidates {
		if err := errors.Join(checkPriceRange(start, mid), checkPriceRange(mid, end)); err != nil {
			return none, err
		}
	}
	return b.fit(func(supply uint64) (curve, uint64, error) {
		forSale, err := b.forSale(supply, threshold, end)
		if err != nil {
			return curve{}, 0, err
		}
		for _, mid := range candidates {
			if c, ok := twoRangeCurve(start, mid, end, forSale, threshold); ok {
				return c, threshold, nil
			}
		}
		return curve{}, 0, fmt.Errorf("%w: no two price ranges sell %d base tokens for %d quote tokens between these prices", ErrInvalidParameter, forSale, threshold)
	})
}

// curveBuilder sizes the curve of a config.
type curveBuilder struct {
	// params are complete but for the curve.
	params dynamicbondingcurve.ConfigParameters
	supply uint64
	// reserved is what the locked vesting and the leftover take of the supply.
	reserved, leftover uint64
	// depositedShare is what the migration fee leaves of the quote tokens.
	depositedShare *big.Rat
}

func newCurveBuilder(settings CurveSettings) (curveBuilder, error) {
	none := curveBuilder{}
	feePercentage := settings.Migration.FeePercentage
	if feePercentage > maxMigrationFeePercentage {
		return none, fmt.Errorf("%w: migration fee of %d%% is over %d%%", ErrInvalidParameter, feePercentage, maxMigrationFeePercentage)
	}
	locked, err := LockedVestingTotal(settings.Token.LockedVesting)
	if err != nil {
		return none, fmt.Errorf("locked vesting: %w", err)
	}
	reserved, err := addU64(locked, settings.Token.Leftover)
	if err != nil || reserved >= settings.Token.TotalSupply {
		return none, fmt.Errorf("%w: the locked vesting and the leftover take the whole supply", ErrInvalidParameter)
	}
	params, err := settings.parameters()
	return curveBuilder{
		params:         params,
		supply:         settings.Token.TotalSupply,
		reserved:       reserved,
		leftover:       settings.Token.Leftover,
		depositedShare: big.NewRat(100-int64(feePercentage), 100),
	}, err
}

// parameters returns the parameters of a config without the curve.
func (s CurveSettings) parameters() (dynamicbondingcurve.ConfigParameters, error) {
	poolFee := s.Migration.PoolFee
	params := dynamicbondingcurve.ConfigParameters{
		PoolFees:                   dynamicbondingcurve.PoolFeeParameters{BaseFee: s.Fees.BaseFee.parameters(), DynamicFee: s.Fees.DynamicFee},
		CollectFeeMode:             uint8(s.Fees.CollectFeeMode),
		MigrationOption:            uint8(MigrationOptionDammV2),
		ActivationType:             uint8(s.ActivationType),
		TokenType:                  uint8(s.Token.Type),
		TokenDecimal:               s.Token.Decimals,
		PartnerLiquidityPercentage: s.Partner.UnlockedPercentage,
		PartnerPermanentLockedLiquidityPercentage: s.Partner.PermanentLockedPercentage,
		PartnerLiquidityVestingInfo:               s.Partner.Vesting,
		CreatorLiquidityPercentage:                s.Creator.UnlockedPercentage,
		CreatorPermanentLockedLiquidityPercentage: s.Creator.PermanentLockedPercentage,
		CreatorLiquidityVestingInfo:               s.Creator.Vesting,
		LockedVesting:                             s.Token.LockedVesting,
		MigrationFeeOption:                        uint8(s.Migration.FeeOption),
		TokenSupply: &dynamicbondingcurve.TokenSupplyParams{
			PreMigrationTokenSupply:  s.Token.TotalSupply,
			PostMigrationTokenSupply: s.Token.TotalSupply,
		},
		CreatorTradingFeePercentage: s.Fees.CreatorPercentage,
		TokenUpdateAuthority:        uint8(s.Token.Authority),
		MigrationFee: dynamicbondingcurve.MigrationFee{
			FeePercentage:        s.Migration.FeePercentage,
			CreatorFeePercentage: s.Migration.CreatorFeePercentage,
		},
		MigratedPoolFee: dynamicbondingcurve.MigratedPoolFee{
			CollectFeeMode: uint8(poolFee.CollectFeeMode),
			PoolFeeBps:     poolFee.FeeBps,
		},
		PoolCreationFee:           s.Fees.PoolCreationFee,
		EnableFirstSwapWithMinFee: s.Fees.FirstSwapWithMinFee,
		CompoundingFeeBps:         poolFee.CompoundingFeeBps,
	}
	if poolFee.HasDynamicFee {
		params.MigratedPoolFee.DynamicFee = 1
	}
	if poolFee.Scheduler == nil {
		return params, nil
	}
	params.MigratedPoolBaseFeeMode = uint8(poolFee.Scheduler.Mode)
	var err error
	params.MigratedPoolMarketCapFeeSchedulerParams, err = poolFee.Scheduler.parameters(poolFee.FeeBps)
	return params, err
}

// singleRange returns a curve that sells its tokens for threshold, and migrates
// at the price of supplyOnMigration.
func (b curveBuilder) singleRange(supplyOnMigration *big.Rat, threshold uint64) (dynamicbondingcurve.ConfigParameters, error) {
	if threshold == 0 {
		return dynamicbondingcurve.ConfigParameters{}, fmt.Errorf("%w: the migration quote threshold is 0", ErrInvalidParameter)
	}
	price := new(big.Rat).SetInt(bigU64(threshold))
	end := sqrtQ64(price.Mul(price, b.depositedShare).Quo(price, supplyOnMigration))
	return b.fit(func(supply uint64) (curve, uint64, error) {
		forSale, err := b.forSale(supply, threshold, end)
		if err != nil {
			return curve{}, 0, err
		}
		// A range sells at the product of its two sqrt prices on average.
		start := mulDiv(bigU64(threshold), oneQ128, new(big.Int).Mul(bigU64(forSale), end), roundUp)
		if err := checkPriceRange(start, end); err != nil {
			return curve{}, 0, err
		}
		return curve{start: start, points: []curvePoint{{end, liquidityOfQuote(bigU64(threshold), start, end)}}}, threshold, nil
	})
}

// twoRangeCurve returns the curve through mid that sells base for quote. It
// fails when one of the ranges would need negative liquidity.
func twoRangeCurve(start, mid, end *big.Int, base, quote uint64) (curve, bool) {
	// The liquidity x and y of the ranges solves
	//
	//	x*basePerX + y*basePerY = base
	//	x*quotePerX + y*quotePerY = quote
	basePerX, basePerY := basePerLiquidity(start, mid), basePerLiquidity(mid, end)
	quotePerX, quotePerY := quotePerLiquidity(start, mid), quotePerLiquidity(mid, end)
	wantBase, wantQuote := new(big.Rat).SetInt(bigU64(base)), new(big.Rat).SetInt(bigU64(quote))

	determinant := crossDifference(basePerX, quotePerY, basePerY, quotePerX)
	x := crossDifference(wantBase, quotePerY, basePerY, wantQuote)
	y := crossDifference(basePerX, wantQuote, wantBase, quotePerX)
	lower, upper := floorRat(x.Quo(x, determinant)), floorRat(y.Quo(y, determinant))
	return curve{start: start, points: []curvePoint{{mid, lower}, {end, upper}}}, lower.Sign() > 0 && upper.Sign() > 0
}

// weightedCurve returns the curve whose sale and migration use supply, with
// liquidity in proportion to weights, and the quote tokens it takes.
func (b curveBuilder) weightedCurve(supply uint64, sqrtPrices []*big.Int, weights []*big.Rat) (curve, uint64, error) {
	if supply <= b.reserved {
		return curve{}, 0, errSupplyTooSmall
	}
	// The migration takes this much base with each quote token of the sale.
	migrated := b.basePerQuote(sqrtPrices[len(sqrtPrices)-1])
	migrated.Mul(migrated, b.depositedShare)
	// With a liquidity equal to the weights, this is all the base it takes.
	needed := new(big.Rat)
	for i, weight := range weights {
		base, quote := basePerLiquidity(sqrtPrices[i], sqrtPrices[i+1]), quotePerLiquidity(sqrtPrices[i], sqrtPrices[i+1])
		base.Add(base, quote.Mul(quote, migrated))
		needed.Add(needed, base.Mul(base, weight))
	}
	scale := new(big.Rat).SetInt(bigU64(supply - b.reserved))
	scale.Quo(scale, needed)

	c, quote := curve{start: sqrtPrices[0]}, new(big.Int)
	for i, weight := range weights {
		point := curvePoint{sqrtPrices[i+1], floorRat(new(big.Rat).Mul(scale, weight))}
		quote.Add(quote, quoteBetween(sqrtPrices[i], point.sqrtPrice, point.liquidity, roundUp))
		c.points = append(c.points, point)
	}
	threshold, err := toU64(quote)
	if err != nil {
		return curve{}, 0, fmt.Errorf("migration quote threshold: %w", err)
	}
	return c, threshold, nil
}

var errSupplyTooSmall = fmt.Errorf("%w: the supply is too small for the curve", ErrInvalidParameter)

// fit returns the parameters with the curve that build makes for the supply. The
// program rounds what a curve needs up, which can come out over the supply. The
// curve is then built for a little less.
func (b curveBuilder) fit(build func(supply uint64) (c curve, threshold uint64, err error)) (dynamicbondingcurve.ConfigParameters, error) {
	none := dynamicbondingcurve.ConfigParameters{}
	for supply, excess := b.supply, uint64(0); ; {
		c, threshold, err := build(supply)
		if err != nil {
			return none, err
		}
		params, err := b.withCurve(c, threshold)
		if err != nil {
			return none, err
		}
		needs, err := newCurveNeeds(params)
		if err != nil {
			return none, err
		}
		available := b.supply - b.leftover
		if needs.supplyWithBuffer <= available {
			return params, nil
		}
		excess = 2*excess + needs.supplyWithBuffer - available
		if supply, err = subU64(b.supply, excess); err != nil {
			return none, errSupplyTooSmall
		}
	}
}

func (b curveBuilder) withCurve(c curve, threshold uint64) (dynamicbondingcurve.ConfigParameters, error) {
	params := b.params
	params.MigrationQuoteThreshold = threshold
	var err error
	if params.SqrtStartPrice, err = toU128("start price", c.start); err != nil {
		return params, err
	}
	params.Curve = make([]dynamicbondingcurve.LiquidityDistributionParameters, len(c.points))
	for i, point := range c.points {
		if params.Curve[i].SqrtPrice, err = toU128("curve price", point.sqrtPrice); err != nil {
			return params, err
		}
		if params.Curve[i].Liquidity, err = toU128("curve liquidity", point.liquidity); err != nil {
			return params, err
		}
	}
	return params, nil
}

// supplyOnMigration returns the base tokens that a single price range between
// two market caps leaves for the migrated pool.
func (b curveBuilder) supplyOnMigration(initialMarketCap, migrationMarketCap uint64) (*big.Rat, error) {
	if initialMarketCap == 0 || initialMarketCap >= migrationMarketCap {
		return nil, fmt.Errorf("%w: the initial market cap of %d is not between 0 and the migration market cap of %d", ErrInvalidParameter, initialMarketCap, migrationMarketCap)
	}
	// The range sells at the geometric mean of the two prices on average, and the
	// migration is at the upper one. So for each token that is sold,
	// sqrt(initial / migration) goes into the migrated pool, less the fee.
	squared := mulDiv(bigU64(initialMarketCap), new(big.Int).Lsh(oneQ128, 128), bigU64(migrationMarketCap), roundDown)
	ratio := new(big.Rat).SetFrac(squared.Sqrt(squared), oneQ128)
	ratio.Mul(ratio, b.depositedShare)
	share := new(big.Rat).Add(ratio, big.NewRat(1, 1))
	share.Quo(ratio, share)
	return share.Mul(share, new(big.Rat).SetInt(bigU64(b.supply-b.reserved))), nil
}

// shareOfSupply returns a percentage of the supply.
func (b curveBuilder) shareOfSupply(percentage float64) (*big.Rat, error) {
	if !(percentage > 0 && percentage < 100) {
		return nil, fmt.Errorf("%w: %g%% of the supply on migration", ErrInvalidParameter, percentage)
	}
	share := new(big.Rat).SetFloat64(percentage)
	return share.Mul(share, new(big.Rat).SetFrac(bigU64(b.supply), big.NewInt(100))), nil
}

// threshold returns the quote tokens that a pool has to take in to deposit
// supplyOnMigration at a market cap.
func (b curveBuilder) threshold(migrationMarketCap uint64, supplyOnMigration *big.Rat) (uint64, error) {
	quote := new(big.Rat).SetFrac(bigU64(migrationMarketCap), bigU64(b.supply))
	quote.Mul(quote, supplyOnMigration).Quo(quote, b.depositedShare)
	threshold, err := toU64(floorRat(quote))
	if err != nil {
		return 0, fmt.Errorf("migration quote threshold: %w", err)
	}
	return threshold, nil
}

// forSale returns what is left of supply for the curve after the migration.
func (b curveBuilder) forSale(supply, threshold uint64, migrationSqrtPrice *big.Int) (uint64, error) {
	quote := migrationQuoteAmount(threshold, b.params.MigrationFee.FeePercentage)
	base, err := migrationBaseAmount(quote, migrationSqrtPrice, MigratedCollectFeeMode(b.params.MigratedPoolFee.CollectFeeMode))
	if err != nil {
		return 0, fmt.Errorf("base tokens of the migration: %w", err)
	}
	taken, err := addU64(base, b.reserved)
	if err != nil || taken >= supply {
		return 0, errSupplyTooSmall
	}
	return supply - taken, nil
}

// basePerQuote returns the base tokens that go into the migrated pool with each
// quote token.
func (b curveBuilder) basePerQuote(sqrtPrice *big.Int) *big.Rat {
	if MigratedCollectFeeMode(b.params.MigratedPoolFee.CollectFeeMode) == MigratedCollectFeeModeCompounding {
		return new(big.Rat).SetFrac(oneQ128, new(big.Int).Mul(sqrtPrice, sqrtPrice))
	}
	base := basePerLiquidity(sqrtPrice, maxSqrtPrice)
	return base.Quo(base, quotePerLiquidity(minSqrtPrice, sqrtPrice))
}

func marketCapRange(supply, initialMarketCap, migrationMarketCap uint64) (start, end *big.Int, err error) {
	if start, err = SqrtPriceFromMarketCap(initialMarketCap, supply); err != nil {
		return nil, nil, err
	}
	end, err = SqrtPriceFromMarketCap(migrationMarketCap, supply)
	return start, end, err
}

func checkPriceRange(lower, upper *big.Int) error {
	if lower == nil || upper == nil || lower.Cmp(minSqrtPrice) < 0 || upper.Cmp(lower) <= 0 || upper.Cmp(maxSqrtPrice) >= 0 {
		return fmt.Errorf("%w: price range from sqrt price %s to %s", ErrInvalidParameter, lower, upper)
	}
	return nil
}

// basePerLiquidity returns the base tokens that a unit of liquidity holds
// between two prices.
func basePerLiquidity(lower, upper *big.Int) *big.Rat {
	return new(big.Rat).SetFrac(new(big.Int).Sub(upper, lower), new(big.Int).Mul(lower, upper))
}

// quotePerLiquidity returns the quote tokens that a unit of liquidity holds
// between two prices.
func quotePerLiquidity(lower, upper *big.Int) *big.Rat {
	return new(big.Rat).SetFrac(new(big.Int).Sub(upper, lower), oneQ128)
}

// crossDifference returns a*b - c*d.
func crossDifference(a, b, c, d *big.Rat) *big.Rat {
	left := new(big.Rat).Mul(a, b)
	return left.Sub(left, new(big.Rat).Mul(c, d))
}

func floorRat(x *big.Rat) *big.Int { return new(big.Int).Div(x.Num(), x.Denom()) }
