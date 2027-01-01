package dbc

import (
	"fmt"
	"math"
	"math/big"

	token2022 "github.com/gagliardetto/solana-go/programs/token-2022"

	"github.com/MeteoraAg/dynamic-bonding-curve-sdk/go/dynamicbondingcurve"
)

// QuoteSwapParams are the parameters of [QuoteSwap].
type QuoteSwapParams struct {
	Pool   dynamicbondingcurve.PoolState
	Config dynamicbondingcurve.PoolConfigState
	// SwapBaseForQuote sells the base token. The default is a buy.
	SwapBaseForQuote bool
	Mode             SwapMode
	// Amount is the input of an exact-in or partial-fill swap, and the output of
	// an exact-out swap. Transfer fees are included.
	Amount uint64
	// SlippageBps is how much worse than the quote the swap may execute.
	SlippageBps uint16
	// CurrentPoint is the slot or time to quote at, from [CurrentPoint].
	CurrentPoint uint64
	// QuoteTransferFee comes from [Client.FetchQuoteTransferFee]. It can be nil
	// for an SPL Token quote mint.
	QuoteTransferFee *token2022.TransferFee
	// HasReferral has to be set when the swap names a referral account.
	HasReferral bool
	// WithPoolCreation has to be set for the first swap of a pool when it is in
	// the transaction that creates the pool. Some configs charge it the lowest
	// fee.
	WithPoolCreation bool
}

// SwapQuote is the expected result of a swap.
type SwapQuote struct {
	// AmountIn is what leaves the owner's token account.
	AmountIn uint64
	// AmountOut is what arrives in the receiver's token account.
	AmountOut uint64
	// Threshold is the least output or, for an exact-out swap, the most input
	// within the slippage. It goes into [SwapParams].
	Threshold uint64
	// Result is what the pool will record: its amounts are without the transfer
	// fees.
	Result dynamicbondingcurve.SwapResult2
}

// QuoteSwap computes the result of a swap from the state of a pool and its
// config.
func QuoteSwap(params QuoteSwapParams) (SwapQuote, error) {
	if params.Amount == 0 {
		return SwapQuote{}, fmt.Errorf("%w: swap amount is 0", ErrInvalidParameter)
	}
	if IsCurveComplete(params.Pool, params.Config) {
		return SwapQuote{}, ErrCurveComplete
	}
	inputFee, outputFee, err := swapTransferFees(params)
	if err != nil {
		return SwapQuote{}, err
	}
	trade, err := newTrade(params)
	if err != nil {
		return SwapQuote{}, err
	}

	if params.Mode == SwapModeExactOut {
		poolOut, err := includeTransferFee(outputFee, params.Amount)
		if err != nil {
			return SwapQuote{}, err
		}
		result, err := trade.exactOut(poolOut)
		if err != nil {
			return SwapQuote{}, err
		}
		amountIn, err := includeTransferFee(inputFee, result.IncludedFeeInputAmount)
		if err != nil {
			return SwapQuote{}, err
		}
		threshold, err := MaxWithSlippage(amountIn, params.SlippageBps)
		if err != nil {
			return SwapQuote{}, err
		}
		return SwapQuote{AmountIn: amountIn, AmountOut: params.Amount, Threshold: threshold, Result: result}, nil
	}

	poolIn, err := inputFee.CalculatePostFeeAmount(params.Amount)
	if err != nil {
		return SwapQuote{}, err
	}
	if poolIn == 0 {
		return SwapQuote{}, fmt.Errorf("%w: the transfer fee takes the whole input of %d", ErrInvalidParameter, params.Amount)
	}
	var result dynamicbondingcurve.SwapResult2
	switch params.Mode {
	case SwapModeExactIn:
		if result, err = trade.fill(poolIn); err == nil && result.AmountLeft > 0 {
			err = fmt.Errorf("%w: the curve has no room for %d of the input", ErrInsufficientLiquidity, result.AmountLeft)
		}
	case SwapModePartialFill:
		result, err = trade.fill(poolIn)
	default:
		err = fmt.Errorf("%w: unknown swap mode %d", ErrInvalidParameter, params.Mode)
	}
	if err != nil {
		return SwapQuote{}, err
	}
	amountIn := params.Amount
	if result.AmountLeft > 0 {
		if amountIn, err = includeTransferFee(inputFee, result.IncludedFeeInputAmount); err != nil {
			return SwapQuote{}, err
		}
		// The fee of a rate limiter is not exact when it is computed backwards.
		if amountIn > params.Amount {
			return SwapQuote{}, fmt.Errorf("%w: the fill costs %d, more than the input of %d",
				ErrInvalidParameter, amountIn, params.Amount)
		}
	}
	amountOut, err := outputFee.CalculatePostFeeAmount(result.OutputAmount)
	if err != nil {
		return SwapQuote{}, err
	}
	threshold, err := MinWithSlippage(amountOut, params.SlippageBps)
	if err != nil {
		return SwapQuote{}, err
	}
	return SwapQuote{AmountIn: amountIn, AmountOut: amountOut, Threshold: threshold, Result: result}, nil
}

// IsCurveComplete reports whether a pool has taken in all the quote tokens it
// migrates with. Such a pool does not trade any more.
func IsCurveComplete(pool dynamicbondingcurve.PoolState, config dynamicbondingcurve.PoolConfigState) bool {
	return pool.QuoteReserve >= config.MigrationQuoteThreshold
}

// swapTransferFees returns the transfer fees of a swap's input and output.
func swapTransferFees(params QuoteSwapParams) (input, output token2022.TransferFee, err error) {
	base := baseTransferFee(params.Config)
	quote, err := quoteTransferFee(params.Config, params.QuoteTransferFee)
	if params.SwapBaseForQuote {
		return base, quote, err
	}
	return quote, base, err
}

// quoteTransferFee returns fee, which can only be nil for an SPL Token quote
// mint.
func quoteTransferFee(config dynamicbondingcurve.PoolConfigState, fee *token2022.TransferFee) (token2022.TransferFee, error) {
	if fee != nil {
		return *fee, nil
	}
	if TokenType(config.QuoteTokenFlag) == TokenTypeToken2022 {
		return token2022.TransferFee{}, fmt.Errorf("%w: no transfer fee for the Token-2022 quote mint", ErrInvalidParameter)
	}
	return token2022.TransferFee{}, nil
}

func baseTransferFee(config dynamicbondingcurve.PoolConfigState) token2022.TransferFee {
	if config.TransferFeeFlag == 0 {
		return token2022.TransferFee{}
	}
	return token2022.TransferFee{MaximumFee: math.MaxUint64, TransferFeeBasisPoints: config.TransferFeeBasisPoints}
}

// includeTransferFee returns the amount to send for received to arrive.
func includeTransferFee(fee token2022.TransferFee, received uint64) (uint64, error) {
	transferFee, err := fee.CalculateInverseFee(received)
	if err != nil {
		return 0, err
	}
	return addU64(received, transferFee)
}

// trade is a swap in one direction against a pool.
type trade struct {
	curve         curve
	sqrtPrice     *big.Int
	migrationSqrt *big.Int
	sell          bool
	fee           tradeFee
	// feeOnInput is set when the fee is taken from the input. Fees are always in
	// the quote token, except when a pool collects them in the output.
	feeOnInput  bool
	hasReferral bool
}

func newTrade(params QuoteSwapParams) (trade, error) {
	fee, err := newTradeFee(params)
	if err != nil {
		return trade{}, err
	}
	return trade{
		curve:         configCurve(params.Config),
		sqrtPrice:     params.Pool.SqrtPrice.BigInt(),
		migrationSqrt: params.Config.MigrationSqrtPrice.BigInt(),
		sell:          params.SwapBaseForQuote,
		fee:           fee,
		feeOnInput:    !params.SwapBaseForQuote && CollectFeeMode(params.Config.CollectFeeMode) == CollectFeeModeQuoteToken,
		hasReferral:   params.HasReferral,
	}, nil
}

// fill swaps as much of amountIn as the curve has room for.
func (t trade) fill(amountIn uint64) (dynamicbondingcurve.SwapResult2, error) {
	none := dynamicbondingcurve.SwapResult2{}
	numerator := t.fee.ofAmount(amountIn)
	swapped, fee := amountIn, uint64(0)
	var err error
	if t.feeOnInput {
		if swapped, fee, err = excludeFee(amountIn, numerator); err != nil {
			return none, err
		}
	}
	var output, nextSqrtPrice, rest *big.Int
	if t.sell {
		output, nextSqrtPrice, rest = t.curve.sellIn(t.sqrtPrice, swapped)
	} else {
		output, nextSqrtPrice, rest = t.curve.buyIn(t.sqrtPrice, t.migrationSqrt, swapped)
	}
	left := rest.Uint64()
	if left > 0 {
		swapped -= left
		amountIn = swapped
		if t.feeOnInput {
			if amountIn, fee, err = t.addFee(swapped); err != nil {
				return none, err
			}
		}
	}
	amountOut, err := toU64(output)
	if err != nil {
		return none, err
	}
	if !t.feeOnInput {
		if amountOut, fee, err = excludeFee(amountOut, numerator); err != nil {
			return none, err
		}
	}
	return t.result(dynamicbondingcurve.SwapResult2{
		IncludedFeeInputAmount: amountIn,
		ExcludedFeeInputAmount: swapped,
		AmountLeft:             left,
		OutputAmount:           amountOut,
	}, nextSqrtPrice, fee)
}

func (t trade) exactOut(amountOut uint64) (dynamicbondingcurve.SwapResult2, error) {
	none := dynamicbondingcurve.SwapResult2{}
	grossOut, fee := amountOut, uint64(0)
	var err error
	if !t.feeOnInput {
		if grossOut, fee, err = t.addFee(amountOut); err != nil {
			return none, err
		}
	}
	swapOut := t.curve.buyOut
	if t.sell {
		swapOut = t.curve.sellOut
	}
	input, nextSqrtPrice, err := swapOut(t.sqrtPrice, grossOut)
	if err != nil {
		return none, err
	}
	if nextSqrtPrice.Cmp(t.migrationSqrt) > 0 {
		return none, ErrInsufficientLiquidity
	}
	swapped, err := toU64(input)
	if err != nil {
		return none, err
	}
	amountIn := swapped
	if t.feeOnInput {
		if amountIn, fee, err = t.addFee(swapped); err != nil {
			return none, err
		}
	}
	return t.result(dynamicbondingcurve.SwapResult2{
		IncludedFeeInputAmount: amountIn,
		ExcludedFeeInputAmount: swapped,
		OutputAmount:           amountOut,
	}, nextSqrtPrice, fee)
}

func (t trade) addFee(rest uint64) (amount, fee uint64, err error) {
	numerator, err := t.fee.ofRest(rest)
	if err != nil {
		return 0, 0, err
	}
	return includeFee(rest, numerator)
}

// result adds the split of the fee and the price after the swap.
func (t trade) result(result dynamicbondingcurve.SwapResult2, nextSqrtPrice *big.Int, fee uint64) (dynamicbondingcurve.SwapResult2, error) {
	split, err := splitFee(fee, t.hasReferral)
	if err != nil {
		return dynamicbondingcurve.SwapResult2{}, err
	}
	result.TradingFee = split.trading
	result.ProtocolFee = split.protocol
	result.ReferralFee = split.referral
	result.NextSqrtPrice, err = toU128("next sqrt price", nextSqrtPrice)
	return result, err
}

// tradeFee is the fee numerator of a swap, which depends on the amount when a
// rate limiter applies.
type tradeFee struct {
	fixed   uint64
	limiter *rateLimiter
	total   func(baseFee *big.Int) uint64
}

func newTradeFee(params QuoteSwapParams) (tradeFee, error) {
	pool, config := params.Pool, params.Config
	if params.WithPoolCreation && !params.HasReferral && config.EnableFirstSwapWithMinFee == 1 && pool.HasSwap == 0 {
		baseFee, err := ConfigBaseFee(config)
		if err != nil {
			return tradeFee{}, err
		}
		fixed, err := baseFee.MinNumerator()
		return tradeFee{fixed: fixed}, err
	}
	if limiter, ok := configRateLimiter(config, params.CurrentPoint, pool.ActivationPoint); ok && !params.SwapBaseForQuote {
		return tradeFee{
			limiter: &limiter,
			total:   func(baseFee *big.Int) uint64 { return addDynamicFee(pool, config, baseFee) },
		}, nil
	}
	fixed, err := TradingFeeNumerator(pool, config, params.CurrentPoint)
	return tradeFee{fixed: fixed}, err
}

// ofAmount returns the fee of an amount that includes it.
func (f tradeFee) ofAmount(amount uint64) uint64 {
	if f.limiter == nil {
		return f.fixed
	}
	return f.total(f.limiter.numerator(bigU64(amount)))
}

// ofRest returns the fee of an amount that does not include it.
func (f tradeFee) ofRest(rest uint64) (uint64, error) {
	if f.limiter == nil {
		return f.fixed, nil
	}
	numerator, err := f.limiter.numeratorOfRest(bigU64(rest))
	if err != nil {
		return 0, err
	}
	return f.total(numerator), nil
}
