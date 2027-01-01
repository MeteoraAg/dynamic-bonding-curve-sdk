package dbc_test

import (
	"encoding/json"
	"fmt"
	"os"
	"testing"

	bin "github.com/gagliardetto/binary"
	token2022 "github.com/gagliardetto/solana-go/programs/token-2022"

	"github.com/MeteoraAg/dynamic-bonding-curve-sdk/go/dbc"
	"github.com/MeteoraAg/dynamic-bonding-curve-sdk/go/dynamicbondingcurve"
)

// quoteVector is a pool with quotes of the TypeScript SDK, from
// testdata/vectors.ts.
type quoteVector struct {
	Name             string
	Config, Pool     []byte
	QuoteTransferFee struct {
		Bps uint16
		Max uint64
	}
	Swaps []struct {
		Sell             bool
		Mode             dbc.SwapMode
		Amount           uint64
		CurrentPoint     uint64
		HasReferral      bool
		WithPoolCreation bool
		SlippageBps      uint16
		Want             struct {
			dynamicbondingcurve.SwapResult2
			Error                        bool
			IncludedTransferFeeAmountIn  uint64
			ExcludedTransferFeeAmountOut uint64
			Threshold                    uint64
		}
	}
}

func readVectors[T any](t *testing.T, name string) T {
	t.Helper()
	data, err := os.ReadFile("testdata/" + name)
	if err != nil {
		t.Fatal(err)
	}
	var vectors T
	if err := json.Unmarshal(data, &vectors); err != nil {
		t.Fatal(err)
	}
	return vectors
}

func TestQuotesMatchTypeScript(t *testing.T) {
	for _, vector := range readVectors[[]quoteVector](t, "quotes.json") {
		t.Run(vector.Name, func(t *testing.T) {
			const discriminatorSize = 8
			var config dynamicbondingcurve.PoolConfigState
			if err := bin.NewBorshDecoder(vector.Config[discriminatorSize:]).Decode(&config); err != nil {
				t.Fatal(err)
			}
			var pool dynamicbondingcurve.PoolState
			if err := bin.NewBorshDecoder(vector.Pool[discriminatorSize:]).Decode(&pool); err != nil {
				t.Fatal(err)
			}
			for _, swap := range vector.Swaps {
				label := fmt.Sprintf("swap mode %d of %d, sell %t", swap.Mode, swap.Amount, swap.Sell)
				got, err := dbc.QuoteSwap(dbc.QuoteSwapParams{
					Pool:             pool,
					Config:           config,
					SwapBaseForQuote: swap.Sell,
					Mode:             swap.Mode,
					Amount:           swap.Amount,
					SlippageBps:      swap.SlippageBps,
					CurrentPoint:     swap.CurrentPoint,
					QuoteTransferFee: &token2022.TransferFee{
						TransferFeeBasisPoints: vector.QuoteTransferFee.Bps,
						MaximumFee:             vector.QuoteTransferFee.Max,
					},
					HasReferral:      swap.HasReferral,
					WithPoolCreation: swap.WithPoolCreation,
				})
				want := swap.Want
				if (err != nil) != want.Error {
					t.Errorf("%s: error %v, want error %t", label, err, want.Error)
				}
				if err != nil {
					continue
				}
				wantQuote := dbc.SwapQuote{
					AmountIn:  want.IncludedTransferFeeAmountIn,
					AmountOut: want.ExcludedTransferFeeAmountOut,
					Threshold: want.Threshold,
					Result:    want.SwapResult2,
				}
				wantQuote.Result.NextSqrtPrice.Endianness = nil
				if got != wantQuote {
					t.Errorf("%s:\n%+v, want\n%+v", label, got, wantQuote)
				}
			}
		})
	}
}

// The pool sells more than half the tokens that fit in a u64, for a fee of half.
// The protocol gets a fifth of the fee, and the referral a fifth of that.
func TestQuoteSwapLargeFee(t *testing.T) {
	start, end := bin.Uint128{Lo: 1 << 54}, bin.Uint128{Lo: 1 << 55}
	config := dynamicbondingcurve.PoolConfigState{
		CollectFeeMode:          uint8(dbc.CollectFeeModeOutputToken),
		MigrationQuoteThreshold: 3 << 43,
		MigrationSqrtPrice:      end,
		SqrtStartPrice:          start,
	}
	config.PoolFees.BaseFee.CliffFeeNumerator = 500_000_000
	config.Curve[0] = dynamicbondingcurve.LiquidityDistributionConfig{SqrtPrice: end, Liquidity: bin.Uint128{Hi: 3 << 53}}
	quote, err := dbc.QuoteSwap(dbc.QuoteSwapParams{
		Config:      config,
		Pool:        dynamicbondingcurve.PoolState{SqrtPrice: start},
		Mode:        dbc.SwapModePartialFill,
		Amount:      3 << 43,
		HasReferral: true,
	})
	if err != nil {
		t.Fatal(err)
	}
	got := quote.Result
	fee := got.TradingFee + got.ProtocolFee + got.ReferralFee
	if fee < 1<<62 || got.ProtocolFee+got.ReferralFee != fee/5 || got.ReferralFee != fee/5/5 {
		t.Errorf("fee of %d is split into %d, %d and %d", fee, got.TradingFee, got.ProtocolFee, got.ReferralFee)
	}
}
