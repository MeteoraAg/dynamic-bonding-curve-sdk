//go:build integration

package dbc_test

import (
	"context"
	"errors"
	"testing"

	"github.com/gagliardetto/solana-go"
	"github.com/gagliardetto/solana-go/programs/system"
	"github.com/gagliardetto/solana-go/programs/token"
	token2022 "github.com/gagliardetto/solana-go/programs/token-2022"
	"github.com/gagliardetto/solana-go/rpc"

	"github.com/MeteoraAg/dynamic-bonding-curve-sdk/go/dbc"
	"github.com/MeteoraAg/dynamic-bonding-curve-sdk/go/dynamicbondingcurve"
)

func TestClaimTradingFee(t *testing.T) {
	t.Parallel()
	for name, setToken := range tokenKinds {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			partner, creator, trader := newWallet(t), newWallet(t), newWallet(t)
			quoteMint := createMint(t, trader, solana.NewWallet().PrivateKey, nil)
			config := createConfig(t, partner, func(p *dbc.CreateConfigParams) {
				p.QuoteMint = quoteMint
				// Fees in the output token leave fees in both tokens.
				p.Parameters.CollectFeeMode = uint8(dbc.CollectFeeModeOutputToken)
				setToken(p)
			})
			address := createPool(t, creator, config).Address
			threshold := config.Data.MigrationQuoteThreshold
			checkSwap(t, trader, config, address, false, dbc.SwapModeExactIn, threshold/3)
			checkSwap(t, trader, config, address, true, dbc.SwapModeExactIn, config.Data.SwapBaseAmount/10)

			pool := fetchPool(t, address)
			partnerBase, partnerQuote := pool.Data.PartnerBaseFee, pool.Data.PartnerQuoteFee
			if partnerBase == 0 || partnerQuote == 0 || pool.Data.CreatorBaseFee == 0 || pool.Data.CreatorQuoteFee == 0 {
				t.Fatalf("the swaps did not leave all fees: %+v", pool.Data)
			}
			capBase, capQuote := partnerBase/3, partnerQuote/3
			checkClaim(t, partner, client.ClaimPartnerTradingFee, dbc.ClaimTradingFeeParams{
				Pool: pool, Config: config, MaxBaseAmount: &capBase, MaxQuoteAmount: &capQuote,
			}, capBase, capQuote)
			left := fetchPool(t, address).Data
			if left.PartnerBaseFee != partnerBase-capBase || left.PartnerQuoteFee != partnerQuote-capQuote {
				t.Errorf("the pool kept %d and %d of the partner's fees", left.PartnerBaseFee, left.PartnerQuoteFee)
			}
			claimed := dbc.TradingFees(left, config.Data).Partner.Claimed
			if difference := max(claimed.Base, capBase) - min(claimed.Base, capBase); difference > 1 {
				t.Errorf("TradingFees has %d base claimed, want %d", claimed.Base, capBase)
			}
			if difference := max(claimed.Quote, capQuote) - min(claimed.Quote, capQuote); difference > 1 {
				t.Errorf("TradingFees has %d quote claimed, want %d", claimed.Quote, capQuote)
			}
			checkClaim(t, creator, client.ClaimCreatorTradingFee, dbc.ClaimTradingFeeParams{
				Pool: pool, Config: config, Receiver: solana.NewWallet().PublicKey(),
			}, left.CreatorBaseFee, left.CreatorQuoteFee)

			// A completed curve takes the hook off the mint.
			completeCurve(t, trader, config, address)
			pool = fetchPool(t, address)
			checkClaim(t, partner, client.ClaimPartnerTradingFee, dbc.ClaimTradingFeeParams{
				Pool: pool, Config: config,
			}, pool.Data.PartnerBaseFee, pool.Data.PartnerQuoteFee)
			if got := fetchPool(t, address).Data; got.PartnerBaseFee != 0 || got.PartnerQuoteFee != 0 {
				t.Errorf("the partner has %d and %d left", got.PartnerBaseFee, got.PartnerQuoteFee)
			}
		})
	}
}

type claimFunc func(context.Context, dbc.ClaimTradingFeeParams) ([]solana.Instruction, error)

// checkClaim claims and compares what the receiver got with the base and quote
// that left the vaults.
func checkClaim(t *testing.T, claimer solana.PrivateKey, claim claimFunc, params dbc.ClaimTradingFeeParams, base, quote uint64) {
	t.Helper()
	instructions, err := claim(t.Context(), params)
	if err != nil {
		t.Fatal(err)
	}
	receiver := params.Receiver
	if receiver.IsZero() {
		receiver = claimer.PublicKey()
	}
	baseMint, baseProgram := params.Pool.Data.BaseMint, programOf(params.Config.Data.TokenType)
	quoteMint, quoteProgram := params.Config.Data.QuoteMint, programOf(params.Config.Data.QuoteTokenFlag)
	baseBefore := tokenBalance(t, receiver, baseMint, baseProgram)
	quoteBefore := tokenBalance(t, receiver, quoteMint, quoteProgram)
	send(t, claimer, instructions)

	mint, err := client.FetchMint(t.Context(), baseMint)
	if err != nil {
		t.Fatal(err)
	}
	if fee := mint.TransferFeeConfig; fee != nil {
		if base, err = fee.NewerTransferFee.CalculatePostFeeAmount(base); err != nil {
			t.Fatal(err)
		}
	}
	if got := tokenBalance(t, receiver, baseMint, baseProgram) - baseBefore; got != base {
		t.Errorf("received %d base, want %d", got, base)
	}
	if got := tokenBalance(t, receiver, quoteMint, quoteProgram) - quoteBefore; got != quote {
		t.Errorf("received %d quote, want %d", got, quote)
	}
}

func TestClaimSOLTradingFee(t *testing.T) {
	t.Parallel()
	partner, creator, trader, feePayer := newWallet(t), newWallet(t), newWallet(t), newWallet(t)
	config := createConfig(t, partner, nil)
	address := createPool(t, creator, config).Address
	buy(t, trader, config, address, dbc.SwapModeExactIn, 3*solana.LAMPORTS_PER_SOL)
	pool := fetchPool(t, address)

	// The partner holds wrapped SOL, which a claim must leave alone.
	const wrapped = 1_000_000
	account := createTokenAccount(t, partner, solana.WrappedSol, solana.TokenProgramID)
	send(t, partner, []solana.Instruction{
		system.NewTransferInstruction(wrapped, partner.PublicKey(), account).Build(),
		token.NewSyncNativeInstruction(account).Build(),
	})
	rent, err := validatorRPC.GetMinimumBalanceForRentExemption(t.Context(), 165, rpc.CommitmentConfirmed)
	if err != nil {
		t.Fatal(err)
	}

	receiver := solana.NewWallet().PublicKey()
	instructions, err := client.ClaimPartnerTradingFee(t.Context(), dbc.ClaimTradingFeeParams{
		Pool: pool, Config: config, Payer: feePayer.PublicKey(), Receiver: receiver,
	})
	if err != nil {
		t.Fatal(err)
	}
	send(t, feePayer, instructions, partner)
	if got := solBalance(t, receiver); got != pool.Data.PartnerQuoteFee+rent {
		t.Errorf("the receiver has %d lamports, want %d and the rent of %d", got, pool.Data.PartnerQuoteFee, rent)
	}
	if got := tokenBalance(t, partner.PublicKey(), solana.WrappedSol, solana.TokenProgramID); got != wrapped {
		t.Errorf("the partner has %d wrapped SOL, want %d", got, wrapped)
	}

	// The creator pays for the temporary account and gets its rent back.
	createTokenAccount(t, creator, pool.Data.BaseMint, solana.TokenProgramID)
	instructions, err = client.ClaimCreatorTradingFee(t.Context(), dbc.ClaimTradingFeeParams{Pool: pool, Config: config})
	if err != nil {
		t.Fatal(err)
	}
	checkSOL(t, feePayer, creator, instructions, pool.Data.CreatorQuoteFee)
}

// checkSOL sends instructions that another wallet pays the transaction fee of,
// and checks that signer gains amount lamports.
func checkSOL(t *testing.T, feePayer, signer solana.PrivateKey, instructions []solana.Instruction, amount uint64) {
	t.Helper()
	before := solBalance(t, signer.PublicKey())
	send(t, feePayer, instructions, signer)
	if got := solBalance(t, signer.PublicKey()) - before; got != amount || amount == 0 {
		t.Errorf("received %d lamports, want %d", got, amount)
	}
}

func buy(t *testing.T, trader solana.PrivateKey, config dbc.Config, pool solana.PublicKey, mode dbc.SwapMode, amount uint64) {
	t.Helper()
	send(t, trader, swapInstructions(t, dbc.SwapParams{
		Pool: fetchPool(t, pool), Config: config, Owner: trader.PublicKey(), Mode: mode, Amount: amount,
	}))
}

// completeCurve buys what is left of a curve.
func completeCurve(t *testing.T, trader solana.PrivateKey, config dbc.Config, pool solana.PublicKey) {
	t.Helper()
	left := config.Data.MigrationQuoteThreshold - fetchPool(t, pool).Data.QuoteReserve
	buy(t, trader, config, pool, dbc.SwapModePartialFill, 2*left)
	if !dbc.IsCurveComplete(fetchPool(t, pool).Data, config.Data) {
		t.Fatal("the curve is not complete")
	}
}

// A swap cannot take a curve past its threshold by more than a rounding, so the
// pool with a surplus is a genesis account.
var (
	surplusPartner = solana.NewWallet().PrivateKey
	surplusCreator = solana.NewWallet().PrivateKey
	surplusConfig  = solana.NewWallet().PublicKey()
	surplusPool    = solana.NewWallet().PublicKey()
)

const surplus = 300_000

func surplusAccounts() []genesisAccount {
	parameters := configParameters()
	scaleDown(&parameters)
	config, err := dbc.PreviewConfig(dbc.CreateConfigParams{
		Config:           surplusConfig,
		FeeClaimer:       surplusPartner.PublicKey(),
		LeftoverReceiver: surplusPartner.PublicKey(),
		QuoteMint:        solana.WrappedSol,
		Parameters:       parameters,
	}, dbc.TokenTypeSPL)
	if err != nil {
		panic(err)
	}
	pool, err := dbc.PreviewPool(config, 0)
	if err != nil {
		panic(err)
	}
	pool.Config, pool.Creator = surplusConfig, surplusCreator.PublicKey()
	pool.QuoteVault = solana.NewWallet().PublicKey()
	pool.QuoteReserve = config.Data.MigrationQuoteThreshold + surplus
	rent := uint64(2_039_280)
	vault := token2022.Account{
		Mint: solana.WrappedSol, Owner: dbc.PoolAuthority, Amount: pool.QuoteReserve,
		State: token2022.AccountStateInitialized, IsNative: &rent,
	}
	return []genesisAccount{
		{surplusConfig, dynamicbondingcurve.ProgramID, append(dynamicbondingcurve.PoolConfigDiscriminator, encodeBorsh(config.Data)...)},
		{surplusPool, dynamicbondingcurve.ProgramID, append(dynamicbondingcurve.VirtualPoolDiscriminator, encodeBorsh(pool)...)},
		{pool.QuoteVault, solana.TokenProgramID, encodeBin(vault)},
	}
}

type withdrawal struct {
	name   string
	signer solana.PrivateKey
	build  func(dbc.WithdrawParams) ([]solana.Instruction, error)
	amount uint64
}

func checkWithdrawals(t *testing.T, feePayer solana.PrivateKey, params dbc.WithdrawParams, withdrawals []withdrawal) {
	t.Helper()
	for _, w := range withdrawals {
		t.Run(w.name, func(t *testing.T) {
			instructions, err := w.build(params)
			if err != nil {
				t.Fatal(err)
			}
			checkSOL(t, feePayer, w.signer, instructions, w.amount)
		})
	}
}

func TestWithdrawSurplus(t *testing.T) {
	t.Parallel()
	feePayer := newWallet(t)
	// The signers pay the rent of their wrapped SOL accounts, and get it back.
	for _, signer := range []solana.PrivateKey{surplusPartner, surplusCreator} {
		send(t, bank, []solana.Instruction{
			system.NewTransferInstruction(solana.LAMPORTS_PER_SOL, bank.PublicKey(), signer.PublicKey()).Build(),
		})
	}
	params := dbc.WithdrawParams{Pool: fetchPool(t, surplusPool), Config: fetchConfig(t, surplusConfig)}
	split := dbc.PoolSurplus(params.Pool.Data, params.Config.Data)
	// 80% of the surplus is for the partner and the creator, who has 40% of it.
	const shared = surplus * 80 / 100
	if want := (dbc.Surplus{Partner: shared * 60 / 100, Creator: shared * 40 / 100, Protocol: surplus - shared}); split != want {
		t.Errorf("surplus = %+v, want %+v", split, want)
	}
	checkWithdrawals(t, feePayer, params, []withdrawal{
		{"partner", surplusPartner, client.PartnerWithdrawSurplus, split.Partner},
		{"creator", surplusCreator, client.CreatorWithdrawSurplus, split.Creator},
	})
}

func TestWithdrawMigrationFee(t *testing.T) {
	t.Parallel()
	partner, creator, trader, feePayer := newWallet(t), newWallet(t), newWallet(t), newWallet(t)
	config := createConfig(t, partner, func(p *dbc.CreateConfigParams) {
		p.Parameters.MigrationFee = dynamicbondingcurve.MigrationFee{FeePercentage: 15, CreatorFeePercentage: 30}
	})
	address := createPool(t, creator, config).Address
	completeCurve(t, trader, config, address)

	params := dbc.WithdrawParams{Pool: fetchPool(t, address), Config: config}
	amounts, err := dbc.ConfigMigrationAmounts(config.Data, nil)
	if err != nil {
		t.Fatal(err)
	}
	if got, want := amounts.PartnerFee+amounts.CreatorFee, uint64(migrationThreshold*15/100); got != want {
		t.Errorf("the migration fee is %d, want %d", got, want)
	}
	checkWithdrawals(t, feePayer, params, []withdrawal{
		{"partner", partner, client.PartnerWithdrawMigrationFee, amounts.PartnerFee},
		{"creator", creator, client.CreatorWithdrawMigrationFee, amounts.CreatorFee},
	})
}

func TestClaimPartnerPoolCreationFee(t *testing.T) {
	t.Parallel()
	partner, creator := newWallet(t), newWallet(t)
	const creationFee = 10_000_000
	config := createConfig(t, partner, func(p *dbc.CreateConfigParams) { p.Parameters.PoolCreationFee = creationFee })
	pool := createPool(t, creator, config)
	receiver := solana.NewWallet().PublicKey()
	instructions, err := client.ClaimPartnerPoolCreationFee(dbc.ClaimPartnerPoolCreationFeeParams{
		Pool: pool, Config: config, Receiver: receiver,
	})
	if err != nil {
		t.Fatal(err)
	}
	send(t, partner, instructions)
	// The protocol keeps 10% of the fee.
	if got := solBalance(t, receiver); got != creationFee*90/100 {
		t.Errorf("the receiver has %d lamports, want %d", got, creationFee*90/100)
	}
}

func TestTransferPoolCreator(t *testing.T) {
	t.Parallel()
	creator := newWallet(t)
	config := createConfig(t, creator, nil)
	pool := createPool(t, creator, config)
	_, err := client.TransferPoolCreator(dbc.TransferPoolCreatorParams{Pool: pool, NewCreator: creator.PublicKey()})
	if !errors.Is(err, dbc.ErrInvalidParameter) {
		t.Errorf("a transfer to the creator returned %v", err)
	}
	newCreator := solana.NewWallet().PublicKey()
	instructions, err := client.TransferPoolCreator(dbc.TransferPoolCreatorParams{Pool: pool, NewCreator: newCreator})
	if err != nil {
		t.Fatal(err)
	}
	send(t, creator, instructions)
	if got := fetchPool(t, pool.Address).Data.Creator; got != newCreator {
		t.Errorf("the creator is %s, want %s", got, newCreator)
	}
}
