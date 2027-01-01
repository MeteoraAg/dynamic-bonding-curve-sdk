package dbc_test

import (
	"errors"
	"math/big"
	"testing"

	"github.com/gagliardetto/solana-go"

	"github.com/MeteoraAg/dynamic-bonding-curve-sdk/go/dbc"
)

func TestPrices(t *testing.T) {
	tests := []struct {
		price                       string
		baseDecimals, quoteDecimals uint8
		sqrtPrice                   string
	}{
		{"1", 6, 6, "18446744073709551616"},
		{"1", 9, 6, "583337266871351588"},
		{"0.5", 6, 9, "412481737123559485879"},
		{"150.25", 9, 6, "7150344441344836650"},
		{"0.000001234", 6, 6, "20491667593937738"},
	}
	for _, test := range tests {
		price, ok := new(big.Rat).SetString(test.price)
		if !ok {
			t.Fatalf("%q is not a number", test.price)
		}
		sqrtPrice, err := dbc.SqrtPriceFromPrice(price, test.baseDecimals, test.quoteDecimals)
		if err != nil {
			t.Fatal(err)
		}
		if sqrtPrice.String() != test.sqrtPrice {
			t.Errorf("SqrtPriceFromPrice(%s, %d, %d) = %s, want %s", test.price, test.baseDecimals, test.quoteDecimals, sqrtPrice, test.sqrtPrice)
		}
		back := dbc.PriceFromSqrtPrice(sqrtPrice, test.baseDecimals, test.quoteDecimals)
		if got, want := back.FloatString(12), price.FloatString(12); got != want {
			t.Errorf("PriceFromSqrtPrice(%s, %d, %d) = %s, want %s", sqrtPrice, test.baseDecimals, test.quoteDecimals, got, want)
		}
	}
	for _, price := range []*big.Rat{nil, new(big.Rat), big.NewRat(-1, 1)} {
		if _, err := dbc.SqrtPriceFromPrice(price, 6, 6); !errors.Is(err, dbc.ErrInvalidParameter) {
			t.Errorf("price %s: error = %v", price, err)
		}
	}
}

func TestSqrtPriceFromMarketCap(t *testing.T) {
	// A billion tokens with 6 decimals that are worth 30 SOL.
	const marketCap, supply = 30 * solana.LAMPORTS_PER_SOL, 1_000_000_000_000_000
	got, err := dbc.SqrtPriceFromMarketCap(marketCap, supply)
	if err != nil {
		t.Fatal(err)
	}
	want, err := dbc.SqrtPriceFromPrice(big.NewRat(30, 1_000_000_000), 6, 9)
	if err != nil {
		t.Fatal(err)
	}
	if got.Cmp(want) != 0 {
		t.Errorf("sqrt price = %s, want %s", got, want)
	}
	for _, amounts := range [][2]uint64{{0, 1}, {1, 0}} {
		if _, err := dbc.SqrtPriceFromMarketCap(amounts[0], amounts[1]); !errors.Is(err, dbc.ErrInvalidParameter) {
			t.Errorf("market cap %d of %d: error = %v", amounts[0], amounts[1], err)
		}
	}
}
