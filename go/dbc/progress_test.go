package dbc_test

import (
	"math/big"
	"testing"

	"github.com/gagliardetto/solana-go"

	"github.com/MeteoraAg/dynamic-bonding-curve-sdk/go/dbc"
	"github.com/MeteoraAg/dynamic-bonding-curve-sdk/go/dynamicbondingcurve"
)

func TestProgress(t *testing.T) {
	params, err := dbc.BuildCurve(curveSettings(t)["plain"], 20, 80*solana.LAMPORTS_PER_SOL)
	if err != nil {
		t.Fatal(err)
	}
	config, err := dbc.PreviewConfig(dbc.CreateConfigParams{
		LeftoverReceiver: key(1), QuoteMint: solana.WrappedSol, Parameters: params,
	}, dbc.TokenTypeSPL)
	if err != nil {
		t.Fatal(err)
	}
	pool, err := dbc.PreviewPool(config, 0)
	if err != nil {
		t.Fatal(err)
	}
	check := func(wantQuote, wantBase float64) {
		t.Helper()
		if got := dbc.QuoteProgress(pool, config.Data); got != wantQuote {
			t.Errorf("quote progress = %v, want %v", got, wantQuote)
		}
		if got := dbc.BaseProgress(pool, config.Data); got < wantBase-0.001 || got > wantBase {
			t.Errorf("base progress = %v, want %v", got, wantBase)
		}
	}
	check(0, 0)

	// The price rises 16 times over this curve. A quarter of the quote tokens
	// takes the sqrt price from 1 to 1.75, which sells 4/7 of the base tokens.
	start, end := config.Data.SqrtStartPrice.BigInt(), config.Data.MigrationSqrtPrice.BigInt()
	quarter := new(big.Int).Sub(end, start)
	quarter.Add(quarter.Rsh(quarter, 2), start)
	if err := pool.SqrtPrice.UnmarshalJSON([]byte(`"` + quarter.String() + `"`)); err != nil {
		t.Fatal(err)
	}
	pool.QuoteReserve = config.Data.MigrationQuoteThreshold / 4
	check(0.25, 4.0/7)

	pool.SqrtPrice, pool.QuoteReserve = config.Data.MigrationSqrtPrice, config.Data.MigrationQuoteThreshold+5
	check(1, 1)
}

func TestPoolSurplus(t *testing.T) {
	config := dynamicbondingcurve.PoolConfigState{MigrationQuoteThreshold: 1_000, CreatorTradingFeePercentage: 33}
	pool := dynamicbondingcurve.PoolState{QuoteReserve: 999}
	if got := dbc.PoolSurplus(pool, config); got != (dbc.Surplus{}) {
		t.Errorf("surplus before the curve is complete = %+v", got)
	}
	pool.QuoteReserve = 1_999
	if got, want := dbc.PoolSurplus(pool, config), (dbc.Surplus{Partner: 536, Creator: 263, Protocol: 200}); got != want {
		t.Errorf("surplus = %+v, want %+v", got, want)
	}
}

func TestTradingFees(t *testing.T) {
	config := dynamicbondingcurve.PoolConfigState{CreatorTradingFeePercentage: 40}
	pool := dynamicbondingcurve.PoolState{
		Metrics:         dynamicbondingcurve.PoolMetrics{TotalTradingBaseFee: 1_000, TotalTradingQuoteFee: 501},
		PartnerBaseFee:  600,
		PartnerQuoteFee: 100,
		// A swap rounds its split, so a pool can hold more than the estimate.
		CreatorQuoteFee: 202,
	}
	want := dbc.PoolFees{
		Partner: dbc.PartyFees{Claimed: dbc.Amounts{Quote: 201}, Unclaimed: dbc.Amounts{Base: 600, Quote: 100}},
		Creator: dbc.PartyFees{Claimed: dbc.Amounts{Base: 400}, Unclaimed: dbc.Amounts{Quote: 202}},
	}
	if got := dbc.TradingFees(pool, config); got != want {
		t.Errorf("fees = %+v, want %+v", got, want)
	}
}
