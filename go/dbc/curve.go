package dbc

import (
	"math/big"

	"github.com/MeteoraAg/dynamic-bonding-curve-sdk/go/dynamicbondingcurve"
)

// curve is the liquidity that a pool trades on. A point holds the liquidity
// between its own price and that of the point before it, or start for the first.
type curve struct {
	start  *big.Int
	points []curvePoint
}

type curvePoint struct{ sqrtPrice, liquidity *big.Int }

// configCurve returns the curve of a config, without the points it leaves
// unused.
func configCurve(config dynamicbondingcurve.PoolConfigState) curve {
	c := curve{start: config.SqrtStartPrice.BigInt()}
	for _, point := range config.Curve {
		sqrtPrice, liquidity := point.SqrtPrice.BigInt(), point.Liquidity.BigInt()
		if sqrtPrice.Sign() == 0 || liquidity.Sign() == 0 {
			break
		}
		c.points = append(c.points, curvePoint{sqrtPrice, liquidity})
	}
	return c
}

// sellIn returns the quote tokens for amount base tokens, the price after the
// swap, and what is left of amount when the price reaches the start.
func (c curve) sellIn(sqrtPrice *big.Int, amount uint64) (output, nextSqrtPrice, left *big.Int) {
	output, left = new(big.Int), bigU64(amount)
	for i := len(c.points) - 1; i > 0; i-- {
		lower, liquidity := c.points[i-1].sqrtPrice, c.points[i].liquidity
		if lower.Cmp(sqrtPrice) >= 0 {
			continue
		}
		capacity := baseBetween(lower, sqrtPrice, liquidity, roundUp)
		if left.Cmp(capacity) < 0 {
			next := sqrtPriceAfterBaseIn(sqrtPrice, liquidity, left)
			output.Add(output, quoteBetween(next, sqrtPrice, liquidity, roundDown))
			return output, next, new(big.Int)
		}
		output.Add(output, quoteBetween(lower, sqrtPrice, liquidity, roundDown))
		left.Sub(left, capacity)
		sqrtPrice = lower
	}
	if left.Sign() == 0 {
		return output, sqrtPrice, left
	}
	liquidity := c.points[0].liquidity
	next := sqrtPriceAfterBaseIn(sqrtPrice, liquidity, left)
	if next.Cmp(c.start) < 0 {
		next = c.start
		left.Sub(left, baseBetween(next, sqrtPrice, liquidity, roundUp))
	} else {
		left = new(big.Int)
	}
	output.Add(output, quoteBetween(next, sqrtPrice, liquidity, roundDown))
	return output, next, left
}

// buyIn returns the base tokens for amount quote tokens, the price after the
// swap, and what is left of amount when the price reaches stop.
func (c curve) buyIn(sqrtPrice, stop *big.Int, amount uint64) (output, nextSqrtPrice, left *big.Int) {
	output, left = new(big.Int), bigU64(amount)
	for _, point := range c.points {
		upper := minBig(point.sqrtPrice, stop)
		if upper.Cmp(sqrtPrice) <= 0 {
			continue
		}
		capacity := quoteBetween(sqrtPrice, upper, point.liquidity, roundUp)
		if left.Cmp(capacity) < 0 {
			next := sqrtPriceAfterQuoteIn(sqrtPrice, point.liquidity, left)
			output.Add(output, baseBetween(sqrtPrice, next, point.liquidity, roundDown))
			return output, next, new(big.Int)
		}
		output.Add(output, baseBetween(sqrtPrice, upper, point.liquidity, roundDown))
		left.Sub(left, capacity)
		sqrtPrice = upper
	}
	return output, sqrtPrice, left
}

// sellOut returns the base tokens that buy amount quote tokens and the price
// after the swap.
func (c curve) sellOut(sqrtPrice *big.Int, amount uint64) (input, nextSqrtPrice *big.Int, err error) {
	input, left := new(big.Int), bigU64(amount)
	for i := len(c.points) - 1; i > 0; i-- {
		lower, liquidity := c.points[i-1].sqrtPrice, c.points[i].liquidity
		if lower.Cmp(sqrtPrice) >= 0 {
			continue
		}
		capacity := quoteBetween(lower, sqrtPrice, liquidity, roundDown)
		if left.Cmp(capacity) < 0 {
			next := sqrtPriceAfterQuoteOut(sqrtPrice, liquidity, left)
			return input.Add(input, baseBetween(next, sqrtPrice, liquidity, roundUp)), next, nil
		}
		input.Add(input, baseBetween(lower, sqrtPrice, liquidity, roundUp))
		left.Sub(left, capacity)
		sqrtPrice = lower
	}
	if left.Sign() == 0 {
		return input, sqrtPrice, nil
	}
	liquidity := c.points[0].liquidity
	next := sqrtPriceAfterQuoteOut(sqrtPrice, liquidity, left)
	if next.Cmp(c.start) < 0 {
		return nil, nil, ErrInsufficientLiquidity
	}
	return input.Add(input, baseBetween(next, sqrtPrice, liquidity, roundUp)), next, nil
}

// buyOut returns the quote tokens that buy amount base tokens and the price
// after the swap.
func (c curve) buyOut(sqrtPrice *big.Int, amount uint64) (input, nextSqrtPrice *big.Int, err error) {
	input, left := new(big.Int), bigU64(amount)
	for _, point := range c.points {
		if point.sqrtPrice.Cmp(sqrtPrice) <= 0 {
			continue
		}
		capacity := baseBetween(sqrtPrice, point.sqrtPrice, point.liquidity, roundDown)
		if left.Cmp(capacity) < 0 {
			next := sqrtPriceAfterBaseOut(sqrtPrice, point.liquidity, left)
			return input.Add(input, quoteBetween(sqrtPrice, next, point.liquidity, roundUp)), next, nil
		}
		input.Add(input, quoteBetween(sqrtPrice, point.sqrtPrice, point.liquidity, roundUp))
		left.Sub(left, capacity)
		sqrtPrice = point.sqrtPrice
	}
	if left.Sign() != 0 {
		return nil, nil, ErrInsufficientLiquidity
	}
	return input, sqrtPrice, nil
}

// baseSold returns the base tokens that leave the curve while the price rises
// from the start to sqrtPrice.
func (c curve) baseSold(sqrtPrice *big.Int) *big.Int {
	sold, lower := new(big.Int), c.start
	for _, point := range c.points {
		upper := minBig(point.sqrtPrice, sqrtPrice)
		if upper.Cmp(lower) <= 0 {
			break
		}
		sold.Add(sold, baseBetween(lower, upper, point.liquidity, roundUp))
		lower = upper
	}
	return sold
}

// quoteRaised returns the quote tokens that the curve takes in while the price
// rises from the start to sqrtPrice.
func (c curve) quoteRaised(sqrtPrice *big.Int) *big.Int {
	raised, lower := new(big.Int), c.start
	for _, point := range c.points {
		upper := minBig(point.sqrtPrice, sqrtPrice)
		if upper.Cmp(lower) <= 0 {
			break
		}
		raised.Add(raised, quoteBetween(lower, upper, point.liquidity, roundUp))
		lower = upper
	}
	return raised
}

// split divides quote over the points of the curve, from the start up, and
// returns the price at which the curve has taken all of it.
func (c curve) split(quote uint64) (amounts []*big.Int, sqrtPrice *big.Int, err error) {
	left := bigU64(quote)
	sqrtPrice = c.start
	for _, point := range c.points {
		amount := quoteBetween(sqrtPrice, point.sqrtPrice, point.liquidity, roundUp)
		switch {
		case left.Sign() == 0:
			amount = new(big.Int)
		case amount.Cmp(left) > 0:
			amount = new(big.Int).Set(left)
			sqrtPrice = sqrtPriceAfterQuoteIn(sqrtPrice, point.liquidity, left)
		default:
			sqrtPrice = point.sqrtPrice
		}
		left.Sub(left, amount)
		amounts = append(amounts, amount)
	}
	if left.Sign() != 0 {
		return nil, nil, ErrInsufficientLiquidity
	}
	return amounts, sqrtPrice, nil
}

// baseBetween returns the base tokens that liquidity holds between two prices.
func baseBetween(lower, upper, liquidity *big.Int, r rounding) *big.Int {
	return mulDiv(liquidity, new(big.Int).Sub(upper, lower), new(big.Int).Mul(lower, upper), r)
}

// quoteBetween returns the quote tokens that liquidity holds between two prices.
func quoteBetween(lower, upper, liquidity *big.Int, r rounding) *big.Int {
	return mulDiv(liquidity, new(big.Int).Sub(upper, lower), oneQ128, r)
}

// The price after a swap within a point is rounded in favor of the pool.

func sqrtPriceAfterBaseIn(sqrtPrice, liquidity, amount *big.Int) *big.Int {
	denominator := new(big.Int).Mul(amount, sqrtPrice)
	return mulDiv(liquidity, sqrtPrice, denominator.Add(denominator, liquidity), roundUp)
}

// sqrtPriceAfterBaseOut takes an amount below what liquidity holds.
func sqrtPriceAfterBaseOut(sqrtPrice, liquidity, amount *big.Int) *big.Int {
	sold := new(big.Int).Mul(amount, sqrtPrice)
	return mulDiv(liquidity, sqrtPrice, new(big.Int).Sub(liquidity, sold), roundUp)
}

func sqrtPriceAfterQuoteIn(sqrtPrice, liquidity, amount *big.Int) *big.Int {
	rise := mulDiv(amount, oneQ128, liquidity, roundDown)
	return rise.Add(rise, sqrtPrice)
}

func sqrtPriceAfterQuoteOut(sqrtPrice, liquidity, amount *big.Int) *big.Int {
	return new(big.Int).Sub(sqrtPrice, mulDiv(amount, oneQ128, liquidity, roundUp))
}

func minBig(x, y *big.Int) *big.Int {
	if x.Cmp(y) < 0 {
		return x
	}
	return y
}
