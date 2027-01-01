//go:build integration

package dbc_test

import (
	"fmt"
	"testing"

	"github.com/gagliardetto/solana-go"
	associatedtokenaccount "github.com/gagliardetto/solana-go/programs/associated-token-account"
	token2022 "github.com/gagliardetto/solana-go/programs/token-2022"
	"github.com/gagliardetto/solana-go/rpc"

	"github.com/MeteoraAg/dynamic-bonding-curve-sdk/go/dbc"
	"github.com/MeteoraAg/dynamic-bonding-curve-sdk/go/dynamicbondingcurve"
)

func TestSwapMatchesQuote(t *testing.T) {
	t.Parallel()
	baseFees := map[string]dynamicbondingcurve.BaseFeeParameters{
		"fixed fee": {CliffFeeNumerator: 10_000_000},
		"linear scheduler": {
			CliffFeeNumerator: 500_000_000,
			FirstFactor:       100,
			SecondFactor:      3_600,
			ThirdFactor:       4_000_000,
			BaseFeeMode:       uint8(dbc.BaseFeeModeFeeSchedulerLinear),
		},
	}
	for baseFeeName, baseFee := range baseFees {
		for _, collectFeeMode := range []dbc.CollectFeeMode{dbc.CollectFeeModeQuoteToken, dbc.CollectFeeModeOutputToken} {
			for tokenName, setToken := range tokenKinds {
				t.Run(fmt.Sprintf("%s, collect fee mode %d, %s", baseFeeName, collectFeeMode, tokenName), func(t *testing.T) {
					t.Parallel()
					trader := newWallet(t)
					quoteMint := createMint(t, trader, solana.NewWallet().PrivateKey, nil)
					config := createConfig(t, trader, func(p *dbc.CreateConfigParams) {
						p.QuoteMint = quoteMint
						p.Parameters.PoolFees.BaseFee = baseFee
						p.Parameters.CollectFeeMode = uint8(collectFeeMode)
						setToken(p)
					})
					checkSwaps(t, trader, config, createPool(t, trader, config).Address)
				})
			}
		}
	}
}

func TestSwapWithQuoteTransferFee(t *testing.T) {
	t.Parallel()
	trader := newWallet(t)
	quoteMint := createMint(t, trader, badgedMints[1], &token2022.TransferFee{TransferFeeBasisPoints: 250, MaximumFee: 30_000_000})
	config := createConfig(t, trader, func(p *dbc.CreateConfigParams) {
		fixedSupply(&p.Parameters)
		p.QuoteMint = quoteMint
	})
	checkSwaps(t, trader, config, createPool(t, trader, config).Address)
}

func TestSwapWithDynamicFee(t *testing.T) {
	t.Parallel()
	trader := newWallet(t)
	quoteMint := createMint(t, trader, solana.NewWallet().PrivateKey, nil)
	config := createConfig(t, trader, func(p *dbc.CreateConfigParams) {
		p.QuoteMint = quoteMint
		p.Parameters.PoolFees.DynamicFee = dynamicFee()
	})
	pool := createPool(t, trader, config)
	for range 2 {
		checkSwap(t, trader, config, pool.Address, false, dbc.SwapModeExactIn, 1_000_000_000)
		checkSwap(t, trader, config, pool.Address, true, dbc.SwapModeExactOut, 400_000_000)
	}
	fee, err := dbc.TradingFeeNumerator(fetchPool(t, pool.Address).Data, config.Data, chainTime(t))
	if err != nil {
		t.Fatal(err)
	}
	if fee <= dbc.FeeDenominator/100 {
		t.Errorf("fee is %d after swaps, want more than the base fee", fee)
	}
}

func TestSwapWithRateLimiter(t *testing.T) {
	t.Parallel()
	trader := newWallet(t)
	createMint(t, trader, rateLimitedQuote, nil)
	checkSwaps(t, trader, fetchConfig(t, rateLimitedConfig), rateLimitedPool)
}

// checkSwaps trades in all directions and modes until the curve is complete.
func checkSwaps(t *testing.T, trader solana.PrivateKey, config dbc.Config, pool solana.PublicKey) {
	t.Helper()
	quoteToFill, baseForSale := config.Data.MigrationQuoteThreshold, config.Data.SwapBaseAmount
	supply := fetchPool(t, pool).Data.BaseReserve
	for _, swap := range []struct {
		sell   bool
		mode   dbc.SwapMode
		amount uint64
	}{
		{false, dbc.SwapModeExactIn, quoteToFill / 3},
		{true, dbc.SwapModeExactIn, baseForSale / 50},
		{false, dbc.SwapModeExactOut, baseForSale / 20},
		{true, dbc.SwapModeExactOut, quoteToFill / 811},
		{true, dbc.SwapModePartialFill, baseForSale / 997},
		{false, dbc.SwapModePartialFill, quoteToFill / 101},
		{false, dbc.SwapModePartialFill, quoteToFill * 10},
	} {
		checkSwap(t, trader, config, pool, swap.sell, swap.mode, swap.amount)
		checkReserves(t, config, fetchPool(t, pool).Data, supply)
	}
	if !dbc.IsCurveComplete(fetchPool(t, pool).Data, config.Data) {
		t.Error("the curve is not complete after more than it takes")
	}
}

// checkReserves compares what a pool sold and raised with what its price says.
func checkReserves(t *testing.T, config dbc.Config, pool dynamicbondingcurve.PoolState, supply uint64) {
	t.Helper()
	sold, err := dbc.BaseSold(config.Data, pool.SqrtPrice.BigInt())
	if err != nil {
		t.Fatal(err)
	}
	raised, err := dbc.QuoteRaised(config.Data, pool.SqrtPrice.BigInt())
	if err != nil {
		t.Fatal(err)
	}
	// Each swap rounds in favor of the pool.
	const tolerance = 10
	if got := supply - pool.BaseReserve; got > sold || got+tolerance < sold {
		t.Errorf("the pool sold %d, its price says %d", got, sold)
	}
	if got := pool.QuoteReserve; got < raised || got > raised+tolerance {
		t.Errorf("the pool raised %d, its price says %d", got, raised)
	}
}

// checkSwap quotes and sends a swap, and compares the quote with the program's
// event and the trader's balances.
func checkSwap(t *testing.T, trader solana.PrivateKey, config dbc.Config, address solana.PublicKey, sell bool, mode dbc.SwapMode, amount uint64) {
	t.Helper()
	pool := fetchPool(t, address)
	quoteFee, err := client.FetchQuoteTransferFee(t.Context(), config.Data)
	if err != nil {
		t.Fatal(err)
	}
	quote, err := dbc.QuoteSwap(dbc.QuoteSwapParams{
		Pool:             pool.Data,
		Config:           config.Data,
		SwapBaseForQuote: sell,
		Mode:             mode,
		Amount:           amount,
		SlippageBps:      50,
		CurrentPoint:     chainTime(t),
		QuoteTransferFee: quoteFee,
	})
	if err != nil {
		t.Fatalf("quote %d in mode %d: %v", amount, mode, err)
	}
	instructions, err := client.Swap(t.Context(), dbc.SwapParams{
		Pool:             pool,
		Config:           config,
		Owner:            trader.PublicKey(),
		SwapBaseForQuote: sell,
		Mode:             mode,
		Amount:           amount,
		Threshold:        quote.Threshold,
	})
	if err != nil {
		t.Fatal(err)
	}
	input, inputProgram := config.Data.QuoteMint, programOf(config.Data.QuoteTokenFlag)
	output, outputProgram := pool.Data.BaseMint, programOf(config.Data.TokenType)
	if sell {
		input, inputProgram, output, outputProgram = output, outputProgram, input, inputProgram
	}
	inputBefore, outputBefore := tokenBalance(t, trader.PublicKey(), input, inputProgram), tokenBalance(t, trader.PublicKey(), output, outputProgram)
	signature := send(t, trader, instructions)

	if got := swapResult(t, signature, pool.HasTransferHook); got != quote.Result {
		t.Errorf("swap of %d in mode %d, sell %t:\n%+v, quoted\n%+v", amount, mode, sell, got, quote.Result)
	}
	if paid := inputBefore - tokenBalance(t, trader.PublicKey(), input, inputProgram); paid != quote.AmountIn {
		t.Errorf("swap of %d in mode %d, sell %t, took %d, quoted %d", amount, mode, sell, paid, quote.AmountIn)
	}
	if received := tokenBalance(t, trader.PublicKey(), output, outputProgram) - outputBefore; received != quote.AmountOut {
		t.Errorf("swap of %d in mode %d, sell %t, returned %d, quoted %d", amount, mode, sell, received, quote.AmountOut)
	}
}

func swapResult(t *testing.T, signature solana.Signature, hook bool) dynamicbondingcurve.SwapResult2 {
	t.Helper()
	var result dynamicbondingcurve.SwapResult2
	if hook {
		result = readEvent[dynamicbondingcurve.EvtSwap2WithTransferHook](t, signature, dynamicbondingcurve.EvtSwap2WithTransferHookDiscriminator).SwapResult
	} else {
		result = readEvent[dynamicbondingcurve.EvtSwap2](t, signature, dynamicbondingcurve.EvtSwap2Discriminator).SwapResult
	}
	result.NextSqrtPrice.Endianness = nil
	return result
}

func TestSwapSOL(t *testing.T) {
	t.Parallel()
	// Another wallet pays the transaction fee, so that the trader's SOL changes
	// by the swap alone.
	trader, feePayer, referrer := newWallet(t), newWallet(t), newWallet(t)
	receiver := solana.NewWallet().PublicKey()
	config := createConfig(t, feePayer, nil)
	pool := createPool(t, feePayer, config)
	referral := createTokenAccount(t, referrer, solana.WrappedSol, solana.TokenProgramID)

	createTokenAccount(t, trader, pool.Data.BaseMint, solana.TokenProgramID)
	const paid = solana.LAMPORTS_PER_SOL
	before := solBalance(t, trader.PublicKey())
	send(t, feePayer, swapInstructions(t, dbc.SwapParams{
		Pool: pool, Config: config, Owner: trader.PublicKey(), Amount: paid,
	}), trader)
	if got := before - solBalance(t, trader.PublicKey()); got != paid {
		t.Errorf("a buy took %d lamports, want %d", got, paid)
	}

	rent, err := validatorRPC.GetMinimumBalanceForRentExemption(t.Context(), 165, rpc.CommitmentConfirmed)
	if err != nil {
		t.Fatal(err)
	}
	for _, to := range []solana.PublicKey{trader.PublicKey(), receiver} {
		pool = fetchPool(t, pool.Address)
		sale := dbc.SwapParams{
			Pool:                 pool,
			Config:               config,
			Owner:                trader.PublicKey(),
			Payer:                feePayer.PublicKey(),
			Receiver:             to,
			SwapBaseForQuote:     true,
			Amount:               10_000_000_000_000,
			ReferralTokenAccount: referral,
		}
		quote, err := dbc.QuoteSwap(dbc.QuoteSwapParams{
			Pool: pool.Data, Config: config.Data, SwapBaseForQuote: true, Amount: sale.Amount, CurrentPoint: chainTime(t), HasReferral: true,
		})
		if err != nil {
			t.Fatal(err)
		}
		sale.Threshold = quote.Threshold
		before, referred := solBalance(t, to), tokenBalance(t, referrer.PublicKey(), solana.WrappedSol, solana.TokenProgramID)
		send(t, feePayer, swapInstructions(t, sale), trader)
		if got := solBalance(t, to) - before; got != quote.AmountOut+rent {
			t.Errorf("%s received %d lamports, want %d and the rent of %d", to, got, quote.AmountOut, rent)
		}
		referred = tokenBalance(t, referrer.PublicKey(), solana.WrappedSol, solana.TokenProgramID) - referred
		if referred == 0 || referred != quote.Result.ReferralFee {
			t.Errorf("the referrer received %d, quoted %d", referred, quote.Result.ReferralFee)
		}
	}
}

func swapInstructions(t *testing.T, params dbc.SwapParams) []solana.Instruction {
	t.Helper()
	instructions, err := client.Swap(t.Context(), params)
	if err != nil {
		t.Fatal(err)
	}
	return instructions
}

// createTokenAccount creates the owner's associated token account.
func createTokenAccount(t *testing.T, owner solana.PrivateKey, mint, program solana.PublicKey) solana.PublicKey {
	t.Helper()
	address, _, err := solana.FindAssociatedTokenAddressWithProgram(owner.PublicKey(), mint, program)
	if err != nil {
		t.Fatal(err)
	}
	send(t, owner, []solana.Instruction{
		associatedtokenaccount.NewCreateIdempotentInstructionWithTokenProgram(owner.PublicKey(), owner.PublicKey(), mint, program).Build(),
	})
	return address
}

func chainTime(t *testing.T) uint64 {
	t.Helper()
	clock, err := client.FetchClock(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	return uint64(clock.UnixTimestamp)
}

func programOf(tokenType uint8) solana.PublicKey {
	if dbc.TokenType(tokenType) == dbc.TokenTypeSPL {
		return solana.TokenProgramID
	}
	return solana.Token2022ProgramID
}
