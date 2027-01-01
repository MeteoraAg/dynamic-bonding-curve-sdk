package dbc

import (
	"fmt"
	"math/big"
)

// PriceFromSqrtPrice returns the price of a whole base token in whole quote
// tokens.
func PriceFromSqrtPrice(sqrtPrice *big.Int, baseDecimals, quoteDecimals uint8) *big.Rat {
	price := new(big.Rat).SetFrac(new(big.Int).Mul(sqrtPrice, sqrtPrice), oneQ128)
	return price.Mul(price, decimalScale(baseDecimals, quoteDecimals))
}

// SqrtPriceFromPrice returns the Q64.64 square root of a price of a whole base
// token in whole quote tokens, rounded down.
func SqrtPriceFromPrice(price *big.Rat, baseDecimals, quoteDecimals uint8) (*big.Int, error) {
	if price == nil || price.Sign() <= 0 {
		return nil, fmt.Errorf("%w: price is not positive", ErrInvalidParameter)
	}
	return sqrtQ64(new(big.Rat).Quo(price, decimalScale(baseDecimals, quoteDecimals))), nil
}

// SqrtPriceFromMarketCap returns the Q64.64 sqrt price at which supply base
// tokens are worth marketCap quote tokens, rounded down. Both are in the
// smallest unit of their token.
func SqrtPriceFromMarketCap(marketCap, supply uint64) (*big.Int, error) {
	if marketCap == 0 || supply == 0 {
		return nil, fmt.Errorf("%w: market cap and supply have to be positive", ErrInvalidParameter)
	}
	return sqrtQ64(new(big.Rat).SetFrac(bigU64(marketCap), bigU64(supply))), nil
}

// sqrtQ64 returns the Q64.64 square root of a price between the smallest units
// of the tokens.
func sqrtQ64(price *big.Rat) *big.Int {
	scaled := mulDiv(price.Num(), oneQ128, price.Denom(), roundDown)
	return scaled.Sqrt(scaled)
}

// decimalScale returns 10^(baseDecimals - quoteDecimals).
func decimalScale(baseDecimals, quoteDecimals uint8) *big.Rat {
	powerOf10 := func(decimals uint8) *big.Int {
		return new(big.Int).Exp(big.NewInt(10), big.NewInt(int64(decimals)), nil)
	}
	return new(big.Rat).SetFrac(powerOf10(baseDecimals), powerOf10(quoteDecimals))
}
