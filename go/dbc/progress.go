package dbc

import (
	"math/big"

	"github.com/MeteoraAg/dynamic-bonding-curve-sdk/go/dynamicbondingcurve"
)

// surplusSharePercent is the part of a surplus that goes to the partner and the
// creator.
const surplusSharePercent = 80

// Amounts are amounts of the two tokens of a pool, in their smallest units.
type Amounts struct{ Base, Quote uint64 }

// QuoteProgress returns how much of the migration quote threshold a pool has
// taken in, from 0 to 1.
func QuoteProgress(pool dynamicbondingcurve.PoolState, config dynamicbondingcurve.PoolConfigState) float64 {
	return progress(bigU64(pool.QuoteReserve), bigU64(config.MigrationQuoteThreshold))
}

// BaseProgress returns how much a pool has sold of the base tokens that it sells
// before the migration, from 0 to 1.
func BaseProgress(pool dynamicbondingcurve.PoolState, config dynamicbondingcurve.PoolConfigState) float64 {
	return progress(configCurve(config).baseSold(pool.SqrtPrice.BigInt()), bigU64(config.SwapBaseAmount))
}

func progress(done, total *big.Int) float64 {
	if done.Cmp(total) >= 0 {
		return 1
	}
	ratio, _ := new(big.Rat).SetFrac(done, total).Float64()
	return ratio
}

// BaseSold returns the base tokens that a pool has sold once its price is at
// sqrtPrice.
func BaseSold(config dynamicbondingcurve.PoolConfigState, sqrtPrice *big.Int) (uint64, error) {
	return toU64(configCurve(config).baseSold(sqrtPrice))
}

// QuoteRaised returns the quote tokens that a pool has taken in once its price
// is at sqrtPrice.
func QuoteRaised(config dynamicbondingcurve.PoolConfigState, sqrtPrice *big.Int) (uint64, error) {
	return toU64(configCurve(config).quoteRaised(sqrtPrice))
}

// Surplus is the split of the quote tokens that a pool took in over its
// migration quote threshold.
type Surplus struct{ Partner, Creator, Protocol uint64 }

// PoolSurplus returns the surplus of a pool, with what was withdrawn already.
// There is none before the curve is complete.
func PoolSurplus(pool dynamicbondingcurve.PoolState, config dynamicbondingcurve.PoolConfigState) Surplus {
	if !IsCurveComplete(pool, config) {
		return Surplus{}
	}
	total := pool.QuoteReserve - config.MigrationQuoteThreshold
	shared := percentOf(total, surplusSharePercent)
	creator := percentOf(shared, config.CreatorTradingFeePercentage)
	return Surplus{Partner: shared - creator, Creator: creator, Protocol: total - shared}
}

// PartyFees are the trading fees of the partner or the creator.
type PartyFees struct{ Claimed, Unclaimed Amounts }

// PoolFees are the trading fees that a pool has collected for its partner and
// its creator.
type PoolFees struct{ Partner, Creator PartyFees }

// TradingFees returns the trading fees of a pool. The claimed amounts are an
// estimate, because a pool does not record them and rounds each swap's split.
func TradingFees(pool dynamicbondingcurve.PoolState, config dynamicbondingcurve.PoolConfigState) PoolFees {
	fees := PoolFees{
		Partner: PartyFees{Unclaimed: Amounts{Base: pool.PartnerBaseFee, Quote: pool.PartnerQuoteFee}},
		Creator: PartyFees{Unclaimed: Amounts{Base: pool.CreatorBaseFee, Quote: pool.CreatorQuoteFee}},
	}
	total := Amounts{Base: pool.Metrics.TotalTradingBaseFee, Quote: pool.Metrics.TotalTradingQuoteFee}
	creator := Amounts{
		Base:  percentOf(total.Base, config.CreatorTradingFeePercentage),
		Quote: percentOf(total.Quote, config.CreatorTradingFeePercentage),
	}
	fees.Creator.Claimed = claimed(creator, fees.Creator.Unclaimed)
	fees.Partner.Claimed = claimed(Amounts{Base: total.Base - creator.Base, Quote: total.Quote - creator.Quote}, fees.Partner.Unclaimed)
	return fees
}

func claimed(total, unclaimed Amounts) Amounts {
	return Amounts{
		Base:  total.Base - min(total.Base, unclaimed.Base),
		Quote: total.Quote - min(total.Quote, unclaimed.Quote),
	}
}

// percentOf returns a percentage up to 100 of an amount, rounded down.
func percentOf(amount uint64, percentage uint8) uint64 {
	return mulDiv(bigU64(amount), big.NewInt(int64(percentage)), big.NewInt(100), roundDown).Uint64()
}
