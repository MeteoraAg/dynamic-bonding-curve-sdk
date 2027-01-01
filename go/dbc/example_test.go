package dbc_test

import (
	"context"
	"fmt"
	"log"
	"math/big"

	"github.com/gagliardetto/solana-go"
	computebudget "github.com/gagliardetto/solana-go/programs/compute-budget"
	"github.com/gagliardetto/solana-go/rpc"

	"github.com/MeteoraAg/dynamic-bonding-curve-sdk/go/dbc"
)

// A launchpad creates one config, and launches every token from it.
func ExampleClient_CreateConfig() {
	ctx := context.Background()
	client := dbc.NewClient(rpc.New(rpc.MainNetBeta_RPC))
	partner := solana.MustPublicKeyFromBase58("PARTNER_WALLET_ADDRESS")

	// From 50% to 1% over the first hour.
	baseFee, err := dbc.FeeSchedulerBaseFee(dbc.FeeSchedulerParams{
		Mode:           dbc.BaseFeeModeFeeSchedulerExponential,
		StartingFeeBps: 5_000,
		EndingFeeBps:   100,
		NumberOfPeriod: 60,
		TotalDuration:  3_600,
	})
	if err != nil {
		log.Fatal(err)
	}
	// A billion tokens, from a market cap of 30 SOL to one of 400 SOL.
	parameters, err := dbc.BuildCurveWithMarketCap(dbc.CurveSettings{
		ActivationType: dbc.ActivationTypeTimestamp,
		Token: dbc.TokenSettings{
			Decimals:    6,
			TotalSupply: 1_000_000_000_000_000,
			Authority:   dbc.TokenAuthorityImmutable,
		},
		Fees:      dbc.FeeSettings{BaseFee: baseFee, CreatorPercentage: 50},
		Migration: dbc.MigrationSettings{FeeOption: dbc.MigrationFeeOptionFixedBps100},
		Partner:   dbc.LiquidityShare{PermanentLockedPercentage: 50},
		Creator:   dbc.LiquidityShare{PermanentLockedPercentage: 50},
	}, 30*solana.LAMPORTS_PER_SOL, 400*solana.LAMPORTS_PER_SOL)
	if err != nil {
		log.Fatal(err)
	}
	key := solana.NewWallet().PrivateKey
	config, err := client.CreateConfig(ctx, dbc.CreateConfigParams{
		Config:           key.PublicKey(),
		Payer:            partner,
		FeeClaimer:       partner,
		LeftoverReceiver: partner,
		QuoteMint:        solana.WrappedSol,
		Parameters:       parameters,
	})
	if err != nil {
		log.Fatal(err)
	}
	// The transaction is signed by the partner and key.
	fmt.Println(config.Config.Address, len(config.Instructions))
}

func ExampleClient_CreatePool() {
	ctx := context.Background()
	client := dbc.NewClient(rpc.New(rpc.MainNetBeta_RPC))
	creator := solana.MustPublicKeyFromBase58("CREATOR_WALLET_ADDRESS")

	config, err := client.FetchConfig(ctx, solana.MustPublicKeyFromBase58("CONFIG_ADDRESS"))
	if err != nil {
		log.Fatal(err)
	}
	clock, err := client.FetchClock(ctx)
	if err != nil {
		log.Fatal(err)
	}
	currentPoint := dbc.CurrentPoint(clock, dbc.ActivationType(config.Data.ActivationType))
	preview, err := dbc.PreviewPool(config, currentPoint)
	if err != nil {
		log.Fatal(err)
	}
	quote, err := dbc.QuoteSwap(dbc.QuoteSwapParams{
		Pool:             preview,
		Config:           config.Data,
		Mode:             dbc.SwapModeExactIn,
		Amount:           solana.LAMPORTS_PER_SOL,
		CurrentPoint:     currentPoint,
		WithPoolCreation: true,
	})
	if err != nil {
		log.Fatal(err)
	}
	mint := solana.NewWallet().PrivateKey
	pool, err := client.CreatePool(ctx, dbc.CreatePoolParams{
		Config:    config,
		BaseMint:  mint.PublicKey(),
		Creator:   creator,
		Name:      "Token",
		Symbol:    "TKN",
		URI:       "https://example.com/token.json",
		FirstBuys: []dbc.FirstBuy{{Buyer: creator, Amount: solana.LAMPORTS_PER_SOL, MinimumAmountOut: quote.AmountOut}},
	})
	if err != nil {
		log.Fatal(err)
	}
	// The transaction is signed by the creator and mint.
	fmt.Println(pool.Pool, len(pool.Instructions))
}

func ExampleClient_Swap() {
	ctx := context.Background()
	client := dbc.NewClient(rpc.New(rpc.MainNetBeta_RPC))
	user := solana.MustPublicKeyFromBase58("YOUR_WALLET_ADDRESS")

	pool, err := client.FetchPoolByBaseMint(ctx, solana.MustPublicKeyFromBase58("TOKEN_MINT_ADDRESS"))
	if err != nil {
		log.Fatal(err)
	}
	config, err := client.FetchConfig(ctx, pool.Data.Config)
	if err != nil {
		log.Fatal(err)
	}
	clock, err := client.FetchClock(ctx)
	if err != nil {
		log.Fatal(err)
	}
	quoteFee, err := client.FetchQuoteTransferFee(ctx, config.Data)
	if err != nil {
		log.Fatal(err)
	}
	// Buys with what is left to raise, if that is less than 1 SOL.
	quote, err := dbc.QuoteSwap(dbc.QuoteSwapParams{
		Pool:             pool.Data,
		Config:           config.Data,
		Mode:             dbc.SwapModePartialFill,
		Amount:           solana.LAMPORTS_PER_SOL,
		SlippageBps:      50,
		CurrentPoint:     dbc.CurrentPoint(clock, dbc.ActivationType(config.Data.ActivationType)),
		QuoteTransferFee: quoteFee,
	})
	if err != nil {
		log.Fatal(err)
	}
	instructions, err := client.Swap(ctx, dbc.SwapParams{
		Pool:      pool,
		Config:    config,
		Owner:     user,
		Mode:      dbc.SwapModePartialFill,
		Amount:    solana.LAMPORTS_PER_SOL,
		Threshold: quote.Threshold,
	})
	if err != nil {
		log.Fatal(err)
	}
	fmt.Println(quote.AmountIn, quote.AmountOut, len(instructions))
}

// A partner claims its fees from every pool of a config.
func ExampleClient_ClaimPartnerTradingFee() {
	ctx := context.Background()
	client := dbc.NewClient(rpc.New(rpc.MainNetBeta_RPC))

	config, err := client.FetchConfig(ctx, solana.MustPublicKeyFromBase58("CONFIG_ADDRESS"))
	if err != nil {
		log.Fatal(err)
	}
	pools, err := client.FetchPoolsByConfig(ctx, config.Address)
	if err != nil {
		log.Fatal(err)
	}
	for _, pool := range pools {
		fees := dbc.TradingFees(pool.Data, config.Data).Partner.Unclaimed
		if fees == (dbc.Amounts{}) {
			continue
		}
		instructions, err := client.ClaimPartnerTradingFee(ctx, dbc.ClaimTradingFeeParams{Pool: pool, Config: config})
		if err != nil {
			log.Fatal(err)
		}
		fmt.Println(fees.Base, fees.Quote, len(instructions))
	}
}

func ExampleClient_MigrateToDammV2() {
	ctx := context.Background()
	client := dbc.NewClient(rpc.New(rpc.MainNetBeta_RPC))
	payer := solana.MustPublicKeyFromBase58("YOUR_WALLET_ADDRESS")

	pool, err := client.FetchPool(ctx, solana.MustPublicKeyFromBase58("POOL_ADDRESS"))
	if err != nil {
		log.Fatal(err)
	}
	config, err := client.FetchConfig(ctx, pool.Data.Config)
	if err != nil {
		log.Fatal(err)
	}
	if !dbc.IsCurveComplete(pool.Data, config.Data) {
		log.Fatal("the curve is not complete")
	}
	params := dbc.MigrationParams{Pool: pool, Config: config, Payer: payer}
	if dbc.MigrationProgress(pool.Data.MigrationProgress) == dbc.MigrationProgressPostBondingCurve {
		locker, err := client.CreateLocker(params)
		if err != nil {
			log.Fatal(err)
		}
		// Send this transaction before the migration.
		fmt.Println(len(locker))
	}
	first, second := solana.NewWallet().PrivateKey, solana.NewWallet().PrivateKey
	migrated, err := client.MigrateToDammV2(dbc.MigrateToDammV2Params{
		MigrationParams:       params,
		FirstPositionNFTMint:  first.PublicKey(),
		SecondPositionNFTMint: second.PublicKey(),
	})
	if err != nil {
		log.Fatal(err)
	}
	instructions := append([]solana.Instruction{
		computebudget.NewSetComputeUnitLimitInstruction(600_000).Build(),
	}, migrated.Instructions...)
	// The transaction is signed by the payer, first and second.
	fmt.Println(migrated.Pool, len(instructions))
}

func ExamplePriceFromSqrtPrice() {
	sqrtPrice := new(big.Int).Lsh(big.NewInt(3), 63) // 1.5 as Q64.64
	fmt.Println(dbc.PriceFromSqrtPrice(sqrtPrice, 9, 6).FloatString(2))
	// Output: 2250.00
}

func ExampleFeeSchedulerBaseFee() {
	fee, err := dbc.FeeSchedulerBaseFee(dbc.FeeSchedulerParams{
		Mode:           dbc.BaseFeeModeFeeSchedulerLinear,
		StartingFeeBps: 5_000,
		EndingFeeBps:   100,
		NumberOfPeriod: 10,
		TotalDuration:  600,
	})
	if err != nil {
		log.Fatal(err)
	}
	fmt.Println(fee.CliffFeeNumerator, fee.PeriodFrequency, fee.ReductionFactor)
	// Output: 500000000 60 49000000
}
