//go:build integration

package dbc_test

import (
	"slices"
	"testing"

	"github.com/gagliardetto/solana-go"

	"github.com/MeteoraAg/dynamic-bonding-curve-sdk/go/dbc"
	"github.com/MeteoraAg/dynamic-bonding-curve-sdk/go/dynamicbondingcurve"
)

// The first buys are quoted before the config and the pool exist, and everything
// runs in one transaction. Only the first one pays the lowest fee.
func TestCreatePoolWithFirstBuys(t *testing.T) {
	t.Parallel()
	for name, setToken := range tokenKinds {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			creator, buyer := newWallet(t), newWallet(t)
			receiver := solana.NewWallet().PublicKey()
			configKey, mint := solana.NewWallet().PrivateKey, solana.NewWallet().PrivateKey
			configParams := dbc.CreateConfigParams{
				Config:           configKey.PublicKey(),
				Payer:            creator.PublicKey(),
				FeeClaimer:       creator.PublicKey(),
				LeftoverReceiver: creator.PublicKey(),
				QuoteMint:        solana.WrappedSol,
				Parameters:       configParameters(),
			}
			configParams.Parameters.EnableFirstSwapWithMinFee = true
			configParams.Parameters.PoolFees.BaseFee = dynamicbondingcurve.BaseFeeParameters{
				CliffFeeNumerator: dbc.FeeDenominator / 2, FirstFactor: 49, SecondFactor: 3_600, ThirdFactor: dbc.FeeDenominator / 100,
			}
			setToken(&configParams)
			hasHook := !configParams.TransferHookProgram.IsZero()
			config, err := client.CreateConfig(t.Context(), configParams)
			if err != nil {
				t.Fatal(err)
			}

			pool, err := dbc.PreviewPool(config.Config, chainTime(t))
			if err != nil {
				t.Fatal(err)
			}
			amount := config.Config.Data.MigrationQuoteThreshold / 10
			first := quoteBuy(t, pool, config.Config, amount, true)
			pool.HasSwap = 1
			pool.SqrtPrice = first.Result.NextSqrtPrice
			pool.QuoteReserve += first.Result.ExcludedFeeInputAmount
			second := quoteBuy(t, pool, config.Config, amount, true)
			if first.AmountOut < second.AmountOut {
				t.Errorf("the first buy returns %d, less than the %d of the second", first.AmountOut, second.AmountOut)
			}

			params := dbc.CreatePoolParams{
				Config:   config.Config,
				BaseMint: mint.PublicKey(),
				Creator:  creator.PublicKey(),
				Name:     "Token",
				Symbol:   "TKN",
				URI:      "https://example.com/token.json",
				FirstBuys: []dbc.FirstBuy{
					{Buyer: creator.PublicKey(), Amount: amount, MinimumAmountOut: first.AmountOut},
					{Buyer: buyer.PublicKey(), Receiver: receiver, Amount: amount, MinimumAmountOut: second.AmountOut},
				},
			}
			received := map[solana.PublicKey]uint64{creator.PublicKey(): first.AmountOut, receiver: second.AmountOut}
			if hasHook {
				// A transaction has no room for the setup of the hook and two buys.
				params.FirstBuys = params.FirstBuys[:1]
				params.FirstBuys[0].TransferHookAccounts = []*solana.AccountMeta{
					solana.Meta(hookCounter(t, mint.PublicKey())).WRITE(),
					solana.Meta(hookProgram),
					solana.Meta(extraMetasAddress(t, hookProgram, mint.PublicKey())),
				}
				delete(received, receiver)
			}
			launch, err := client.CreatePool(t.Context(), params)
			if err != nil {
				t.Fatal(err)
			}
			if hasHook {
				launch.Instructions = slices.Insert(launch.Instructions, 1, hookSetup(t, creator.PublicKey(), mint.PublicKey()))
			}
			send(t, creator, config.Instructions, configKey)
			send(t, creator, launch.Instructions, mint, buyer)

			program := programOf(config.Config.Data.TokenType)
			for owner, want := range received {
				if got := tokenBalance(t, owner, mint.PublicKey(), program); got != want {
					t.Errorf("%s received %d, quoted %d", owner, got, want)
				}
			}
			launched, err := client.FetchPoolByBaseMint(t.Context(), mint.PublicKey())
			if err != nil {
				t.Fatal(err)
			}
			if launched.Address != launch.Pool || launched.Data.Creator != creator.PublicKey() || launched.HasTransferHook != hasHook {
				t.Errorf("launched %+v", launched)
			}
		})
	}
}

func quoteBuy(t *testing.T, pool dynamicbondingcurve.PoolState, config dbc.Config, amount uint64, withCreation bool) dbc.SwapQuote {
	t.Helper()
	quote, err := dbc.QuoteSwap(dbc.QuoteSwapParams{
		Pool: pool, Config: config.Data, Amount: amount, CurrentPoint: pool.ActivationPoint, WithPoolCreation: withCreation,
	})
	if err != nil {
		t.Fatal(err)
	}
	return quote
}

func TestCreateMetadata(t *testing.T) {
	t.Parallel()
	partner, creator, payer := newWallet(t), newWallet(t), newWallet(t)
	pool := createPool(t, creator, createConfig(t, partner, nil))

	metadata := dbc.Metadata{Name: "Launchpad", Website: "https://example.com", Logo: "https://example.com/logo.png"}
	instructions, err := client.CreatePartnerMetadata(dbc.CreatePartnerMetadataParams{
		FeeClaimer: partner.PublicKey(), Payer: payer.PublicKey(), Metadata: metadata,
	})
	if err != nil {
		t.Fatal(err)
	}
	send(t, payer, instructions, partner)
	ofPartner, err := client.FetchPartnerMetadata(t.Context(), partner.PublicKey())
	if err != nil {
		t.Fatal(err)
	}
	if got := (dbc.Metadata{Name: ofPartner.Name, Website: ofPartner.Website, Logo: ofPartner.Logo}); got != metadata {
		t.Errorf("partner metadata = %+v, want %+v", got, metadata)
	}

	metadata.Name = "Token"
	instructions, err = client.CreatePoolMetadata(dbc.CreatePoolMetadataParams{
		Pool: pool.Address, Creator: creator.PublicKey(), Metadata: metadata,
	})
	if err != nil {
		t.Fatal(err)
	}
	send(t, creator, instructions)
	ofPool, err := client.FetchPoolMetadata(t.Context(), pool.Address)
	if err != nil {
		t.Fatal(err)
	}
	if got := (dbc.Metadata{Name: ofPool.Name, Website: ofPool.Website, Logo: ofPool.Logo}); got != metadata {
		t.Errorf("pool metadata = %+v, want %+v", got, metadata)
	}
}
