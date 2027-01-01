# Dynamic Bonding Curve Go SDK

Go client for the Meteora Dynamic Bonding Curve (DBC) program, built on
[solana-go](https://github.com/gagliardetto/solana-go).

```bash
go get github.com/MeteoraAg/dynamic-bonding-curve-sdk/go@latest
```

It has two packages:

- `dbc` is the client: account readers, instruction builders, quotes, curve
  builders, and price, fee and vesting helpers.
- `dynamicbondingcurve` is generated from the program's IDL: account, event and
  error types, and a builder for each single instruction.

The function reference is on
[pkg.go.dev](https://pkg.go.dev/github.com/MeteoraAg/dynamic-bonding-curve-sdk/go/dbc).

## Client

```go
import (
	"github.com/gagliardetto/solana-go"
	"github.com/gagliardetto/solana-go/rpc"

	"github.com/MeteoraAg/dynamic-bonding-curve-sdk/go/dbc"
)

rpcClient := rpc.New(rpc.MainNetBeta_RPC)
client := dbc.NewClient(rpcClient)
```

Reads use the `confirmed` commitment. Pass
`dbc.WithCommitment(rpc.CommitmentFinalized)` to change it.

Builders take accounts that were read before, such as the pool and its config,
and return `[]solana.Instruction`. They create missing token accounts, wrap the
SOL that is paid, and unwrap the SOL that is received. SOL that the wallet holds
wrapped already is not counted, and is unwrapped too.

Nothing is sent, so add the instructions to a transaction, sign it and send it:

```go
func send(ctx context.Context, rpcClient *rpc.Client, wsClient *ws.Client, instructions []solana.Instruction, payer solana.PrivateKey, signers ...solana.PrivateKey) (solana.Signature, error) {
	latest, err := rpcClient.GetLatestBlockhash(ctx, rpc.CommitmentConfirmed)
	if err != nil {
		return solana.Signature{}, err
	}
	transaction, err := solana.NewTransaction(instructions, latest.Value.Blockhash, solana.TransactionPayer(payer.PublicKey()))
	if err != nil {
		return solana.Signature{}, err
	}
	signers = append(signers, payer)
	_, err = transaction.Sign(func(key solana.PublicKey) *solana.PrivateKey {
		for i := range signers {
			if signers[i].PublicKey() == key {
				return &signers[i]
			}
		}
		return nil
	})
	if err != nil {
		return solana.Signature{}, err
	}
	return sendandconfirm.SendAndConfirmTransactionWithBlockhashLifetime(ctx, rpcClient, wsClient, transaction,
		latest.Value.LastValidBlockHeight, rpc.CommitmentConfirmed,
		rpc.TransactionOpts{PreflightCommitment: rpc.CommitmentConfirmed})
}
```

`sendandconfirm` is
`github.com/gagliardetto/solana-go/rpc/sendAndConfirmTransaction`, and
`ws.Connect` opens the `wsClient`. The examples below use this `send`, and leave
out `if err != nil { return err }` after each call.

## Create a config

A config holds the curve, the fees and the migration settings. A launchpad
creates it once and launches every token from it.

```go
baseFee, err := dbc.FixedBaseFee(100) // 1%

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

configKey := solana.NewWallet().PrivateKey
config, err := client.CreateConfig(ctx, dbc.CreateConfigParams{
	Config:           configKey.PublicKey(),
	Payer:            partner.PublicKey(),
	FeeClaimer:       partner.PublicKey(),
	LeftoverReceiver: partner.PublicKey(),
	QuoteMint:        solana.WrappedSol,
	Parameters:       parameters,
})
signature, err := send(ctx, rpcClient, wsClient, config.Instructions, partner, configKey)
```

`BuildCurve` takes the share of the supply that migrates and the quote tokens to
raise. The other builders shape the curve: `BuildCurveWithTwoSegments`,
`BuildCurveWithMidPrice`, `BuildCurveWithLiquidityWeights` and
`BuildCurveWithCustomSqrtPrices`.

`FeeSchedulerBaseFee` returns a base fee that drops after the launch, and
`NewDynamicFee` a fee that follows volatility. `NewLockedVesting` and
`NewLiquidityVesting` lock tokens and liquidity after the migration.

## Launch a token

```go
config, err := client.FetchConfig(ctx, configAddress)
clock, err := client.FetchClock(ctx)
currentPoint := dbc.CurrentPoint(clock, dbc.ActivationType(config.Data.ActivationType))

preview, err := dbc.PreviewPool(config, currentPoint)
quote, err := dbc.QuoteSwap(dbc.QuoteSwapParams{
	Pool:             preview,
	Config:           config.Data,
	Mode:             dbc.SwapModeExactIn,
	Amount:           solana.LAMPORTS_PER_SOL,
	CurrentPoint:     currentPoint,
	WithPoolCreation: true,
})

mint := solana.NewWallet().PrivateKey
pool, err := client.CreatePool(ctx, dbc.CreatePoolParams{
	Config:   config,
	BaseMint: mint.PublicKey(),
	Creator:  creator.PublicKey(),
	Name:     "Token",
	Symbol:   "TKN",
	URI:      "https://example.com/token.json",
	FirstBuys: []dbc.FirstBuy{{
		Buyer:            creator.PublicKey(),
		Amount:           solana.LAMPORTS_PER_SOL,
		MinimumAmountOut: quote.AmountOut,
	}},
})
signature, err := send(ctx, rpcClient, wsClient, pool.Instructions, creator, mint)
```

`FirstBuys` is optional. `CreatePool` also takes the `Config` that `CreateConfig`
returns, before it is on chain.

## Swap

```go
pool, err := client.FetchPoolByBaseMint(ctx, tokenMint)
config, err := client.FetchConfig(ctx, pool.Data.Config)
clock, err := client.FetchClock(ctx)
quoteFee, err := client.FetchQuoteTransferFee(ctx, config.Data)

quote, err := dbc.QuoteSwap(dbc.QuoteSwapParams{
	Pool:             pool.Data,
	Config:           config.Data,
	Mode:             dbc.SwapModePartialFill,
	Amount:           solana.LAMPORTS_PER_SOL,
	SlippageBps:      50, // 0.5%
	CurrentPoint:     dbc.CurrentPoint(clock, dbc.ActivationType(config.Data.ActivationType)),
	QuoteTransferFee: quoteFee,
})

instructions, err := client.Swap(ctx, dbc.SwapParams{
	Pool:      pool,
	Config:    config,
	Owner:     user.PublicKey(),
	Mode:      dbc.SwapModePartialFill,
	Amount:    solana.LAMPORTS_PER_SOL,
	Threshold: quote.Threshold,
})
signature, err := send(ctx, rpcClient, wsClient, instructions, user)
```

`SwapBaseForQuote` sells the token. `SwapModePartialFill` takes only what the
curve still needs, `SwapModeExactIn` fails when it cannot take the whole input,
and `SwapModeExactOut` swaps for an exact output.

## Claim fees

```go
instructions, err := client.ClaimPartnerTradingFee(ctx, dbc.ClaimTradingFeeParams{
	Pool:   pool,
	Config: config,
})
signature, err := send(ctx, rpcClient, wsClient, instructions, partner)
```

`ClaimCreatorTradingFee` is the same for the creator of the pool, and
`dbc.TradingFees` returns what both can claim. Once the curve is complete, each
side withdraws its surplus with `PartnerWithdrawSurplus` and
`CreatorWithdrawSurplus`, and its share of a migration fee with
`PartnerWithdrawMigrationFee` and `CreatorWithdrawMigrationFee`.

## Migrate to DAMM v2

Anyone can migrate a pool with a complete curve. `dbc.IsCurveComplete` tells when
it is.

```go
params := dbc.MigrationParams{Pool: pool, Config: config, Payer: payer.PublicKey()}

// Only for a config with locked vesting.
if dbc.MigrationProgress(pool.Data.MigrationProgress) == dbc.MigrationProgressPostBondingCurve {
	locker, err := client.CreateLocker(params)
	signature, err := send(ctx, rpcClient, wsClient, locker, payer)
}

first, second := solana.NewWallet().PrivateKey, solana.NewWallet().PrivateKey
migrated, err := client.MigrateToDammV2(dbc.MigrateToDammV2Params{
	MigrationParams:       params,
	FirstPositionNFTMint:  first.PublicKey(),
	SecondPositionNFTMint: second.PublicKey(),
})
limit := computebudget.NewSetComputeUnitLimitInstruction(600_000).Build()
instructions := append([]solana.Instruction{limit}, migrated.Instructions...)
signature, err := send(ctx, rpcClient, wsClient, instructions, payer, first, second)
```

`computebudget` is
`github.com/gagliardetto/solana-go/programs/compute-budget`. `WithdrawLeftover`
then sends what is left of a fixed supply to the leftover receiver.

## Errors

Errors wrap `dbc.ErrInvalidParameter`, `dbc.ErrCurveComplete` and the others in
the package, for `errors.Is`. The program's own errors are
`dynamicbondingcurve.DynamicbondingcurveError`.

## Development

Run from the root of the repository:

```bash
pnpm generate:go                          # dynamicbondingcurve and the test vectors
cd go
go test ./...                             # offline, against the TypeScript SDK's quotes and curves
go test -tags integration ./...           # also on a local validator
```

The integration tests need `solana-test-validator` 4.1.2 or later. They run the
programs in `tests/fixtures`.
