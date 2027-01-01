//go:build integration

package dbc_test

import (
	"encoding/binary"
	"errors"
	"math"
	"math/big"
	"slices"
	"strconv"
	"testing"

	bin "github.com/gagliardetto/binary"
	"github.com/gagliardetto/solana-go"
	computebudget "github.com/gagliardetto/solana-go/programs/compute-budget"
	"github.com/gagliardetto/solana-go/programs/system"
	token2022 "github.com/gagliardetto/solana-go/programs/token-2022"
	"github.com/gagliardetto/solana-go/rpc"

	"github.com/MeteoraAg/dynamic-bonding-curve-sdk/go/dbc"
	"github.com/MeteoraAg/dynamic-bonding-curve-sdk/go/dynamicbondingcurve"
)

// claimAndMigrationAccounts returns a pool with a surplus, and the DAMM v2
// configs of the fixed 100 bps and the customizable migration fee option, which
// only Meteora can create.
func claimAndMigrationAccounts() []genesisAccount {
	config := func(address string, dynamic bool) genesisAccount {
		// The discriminator and the 320 bytes of a DAMM v2 Config.
		data := make([]byte, 8+320)
		copy(data, []byte{155, 12, 170, 224, 30, 250, 204, 130})
		fields := data[8:]
		copy(fields[32:], dbc.PoolAuthority[:]) // pool creator authority
		fields[240] = 1                         // permission to skip the mint checks
		if dynamic {
			fields[194] = 1 // config type
		} else {
			binary.LittleEndian.PutUint64(fields[64:], dbc.FeeDenominator/100) // cliff fee numerator
			fields[144], fields[146] = 20, 20                                  // protocol and referral fee
			fields[192] = uint8(dbc.ActivationTypeTimestamp)
			putUint128(fields[208:], dbc.MinSqrtPrice())
			putUint128(fields[224:], dbc.MaxSqrtPrice())
		}
		return genesisAccount{solana.MustPublicKeyFromBase58(address), dbc.DammV2ProgramID, data}
	}
	return append(surplusAccounts(),
		config("Hv8Lmzmnju6m7kcokVKvwqz7QPmdX9XfKjJsXz8RXcjp", false),
		config("A8gMrEPJkacWkcb3DGwtJwTe16HktSEfvwtuDh2MCtck", true),
	)
}

func putUint128(data []byte, x *big.Int) {
	x.FillBytes(data[:16])
	slices.Reverse(data[:16])
}

func TestMigrateToDammV2(t *testing.T) {
	t.Parallel()
	vesting := dynamicbondingcurve.LockedVestingParams{
		AmountPerPeriod: 1_000_000_000, Frequency: 60, NumberOfPeriod: 100, CliffUnlockAmount: 5_000_000_000,
	}
	quoteOwner := newWallet(t)
	quoteWithFee := createMint(t, quoteOwner, badgedMints[2], &token2022.TransferFee{TransferFeeBasisPoints: 250, MaximumFee: math.MaxUint64})
	for name, change := range map[string]func(*dbc.CreateConfigParams){
		"fixed fee with vesting": func(p *dbc.CreateConfigParams) {
			fixedSupply(&p.Parameters)
			p.Parameters.MigrationFeeOption = uint8(dbc.MigrationFeeOptionFixedBps100)
			p.Parameters.MigratedPoolFee = dynamicbondingcurve.MigratedPoolFee{}
			p.Parameters.CompoundingFeeBps = 0
			p.Parameters.LockedVesting = vesting
		},
		"vesting that is all cliff": func(p *dbc.CreateConfigParams) {
			p.Parameters.LockedVesting = dynamicbondingcurve.LockedVestingParams{CliffUnlockAmount: 5_000_000_000, Frequency: 1}
		},
		"customizable fee": func(p *dbc.CreateConfigParams) {
			p.Parameters.MigrationFeeOption = uint8(dbc.MigrationFeeOptionCustomizable)
			p.Parameters.MigratedPoolFee = dynamicbondingcurve.MigratedPoolFee{PoolFeeBps: 100}
		},
		"transfer fee": tokenKinds["transfer fee"],
		"transfer fees on both tokens": func(p *dbc.CreateConfigParams) {
			tokenKinds["transfer fee"](p)
			p.QuoteMint = quoteWithFee
		},
		"transfer hook": tokenKinds["transfer hook"],
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			partner, creator, trader := newWallet(t), newWallet(t), newWallet(t)
			receiver := newWallet(t)
			config := createConfig(t, partner, func(p *dbc.CreateConfigParams) {
				p.LeftoverReceiver = receiver.PublicKey()
				change(p)
			})
			address := createPool(t, creator, config).Address
			split, err := dbc.ConfigSupplySplit(config.Data)
			if err != nil {
				t.Fatal(err)
			}
			held := accountBalance(t, fetchPool(t, address).Data.BaseVault)
			if got := split.Curve + split.Migration + split.LockedVesting + split.Leftover; got != held {
				t.Errorf("the supply split adds up to %d, the pool holds %d", got, held)
			}
			if config.Data.QuoteMint == quoteWithFee {
				completeCurve(t, quoteOwner, config, address)
			} else {
				completeCurve(t, trader, config, address)
			}
			// The pool authority lends the rent of the locker and the new pool.
			send(t, trader, []solana.Instruction{
				system.NewTransferInstruction(solana.LAMPORTS_PER_SOL, trader.PublicKey(), dbc.PoolAuthority).Build(),
			})
			params := dbc.MigrationParams{Pool: fetchPool(t, address), Config: config, Payer: trader.PublicKey()}
			if config.Data.LockedVestingConfig != (dynamicbondingcurve.LockedVestingConfig{}) {
				createLocker(t, trader, params)
			}
			migrate(t, trader, partner, creator, params)
			if config.Data.FixedTokenSupplyFlag == 1 {
				withdrawLeftover(t, trader, receiver, params)
			}
		})
	}
}

// createLocker locks a pool's vesting and checks what the escrow holds.
func createLocker(t *testing.T, payer solana.PrivateKey, params dbc.MigrationParams) {
	t.Helper()
	instructions, err := client.CreateLocker(params)
	if err != nil {
		t.Fatal(err)
	}
	send(t, payer, instructions)
	split, err := dbc.ConfigSupplySplit(params.Config.Data)
	if err != nil {
		t.Fatal(err)
	}
	escrow, err := dbc.FindLockerAddress(params.Pool.Address)
	if err != nil {
		t.Fatal(err)
	}
	if got := tokenBalance(t, escrow, params.Pool.Data.BaseMint, programOf(params.Config.Data.TokenType)); got != split.LockedVesting {
		t.Errorf("the locker holds %d, want %d", got, split.LockedVesting)
	}
}

// migrate migrates a pool and checks that the partner and the creator each own a
// position.
func migrate(t *testing.T, payer, partner, creator solana.PrivateKey, params dbc.MigrationParams) {
	t.Helper()
	first, second := solana.NewWallet().PrivateKey, solana.NewWallet().PrivateKey
	migrated, err := client.MigrateToDammV2(dbc.MigrateToDammV2Params{
		MigrationParams:       params,
		FirstPositionNFTMint:  first.PublicKey(),
		SecondPositionNFTMint: second.PublicKey(),
	})
	if err != nil {
		t.Fatal(err)
	}
	limit := computebudget.NewSetComputeUnitLimitInstruction(600_000).Build()
	send(t, payer, append([]solana.Instruction{limit}, migrated.Instructions...), first, second)

	if got := dbc.MigrationProgress(fetchPool(t, params.Pool.Address).Data.MigrationProgress); got != dbc.MigrationProgressCreatedPool {
		t.Errorf("the migration progress is %d", got)
	}
	account, err := validatorRPC.GetAccountInfoWithOpts(t.Context(), migrated.Pool, &rpc.GetAccountInfoOpts{Commitment: rpc.CommitmentConfirmed})
	if err != nil {
		t.Fatal(err)
	}
	if account.Value.Owner != dbc.DammV2ProgramID {
		t.Errorf("the new pool is owned by %s", account.Value.Owner)
	}
	checkMigratedAmounts(t, migrated.Pool, params)
	var owners []solana.PublicKey
	for _, mint := range []solana.PrivateKey{first, second} {
		owners = append(owners, positionOwner(t, mint.PublicKey()))
	}
	if !slices.Contains(owners, partner.PublicKey()) || !slices.Contains(owners, creator.PublicKey()) {
		t.Errorf("the positions belong to %v, want the partner and the creator", owners)
	}
}

// checkMigratedAmounts compares the vaults of a new DAMM v2 pool and the
// protocol's share with ConfigMigrationAmounts.
func checkMigratedAmounts(t *testing.T, dammPool solana.PublicKey, params dbc.MigrationParams) {
	t.Helper()
	pool, config := fetchPool(t, params.Pool.Address).Data, params.Config.Data
	quoteFee, err := client.FetchQuoteTransferFee(t.Context(), config)
	if err != nil {
		t.Fatal(err)
	}
	want, err := dbc.ConfigMigrationAmounts(config, quoteFee)
	if err != nil {
		t.Fatal(err)
	}
	if got := (dbc.Amounts{Base: pool.ProtocolMigrationBaseFeeAmount, Quote: pool.ProtocolMigrationQuoteFeeAmount}); got != want.Protocol {
		t.Errorf("the protocol got %+v, want %+v", got, want.Protocol)
	}
	for _, side := range []struct {
		name string
		mint solana.PublicKey
		want uint64
	}{{"base", pool.BaseMint, want.Pool.Base}, {"quote", config.QuoteMint, want.Pool.Quote}} {
		vault, _, err := solana.FindProgramAddress([][]byte{[]byte("token_vault"), side.mint[:], dammPool[:]}, dbc.DammV2ProgramID)
		if err != nil {
			t.Fatal(err)
		}
		got := accountBalance(t, vault)
		// A pool can leave over what a unit of the quote token is worth.
		if got > side.want || side.want-got > side.want/want.Pool.Quote+1 {
			t.Errorf("the migrated pool has %d %s, want %d", got, side.name, side.want)
		}
	}
}

func accountBalance(t *testing.T, address solana.PublicKey) uint64 {
	t.Helper()
	balance, err := validatorRPC.GetTokenAccountBalance(t.Context(), address, rpc.CommitmentConfirmed)
	if err != nil {
		t.Fatal(err)
	}
	amount, err := strconv.ParseUint(balance.Value.Amount, 10, 64)
	if err != nil {
		t.Fatal(err)
	}
	return amount
}

func positionOwner(t *testing.T, nftMint solana.PublicKey) solana.PublicKey {
	t.Helper()
	address, _, err := solana.FindProgramAddress([][]byte{[]byte("position_nft_account"), nftMint[:]}, dbc.DammV2ProgramID)
	if err != nil {
		t.Fatal(err)
	}
	raw, err := validatorRPC.GetAccountInfoWithOpts(t.Context(), address, &rpc.GetAccountInfoOpts{Commitment: rpc.CommitmentConfirmed})
	if err != nil {
		t.Fatal(err)
	}
	var account token2022.Account
	if err := bin.NewBinDecoder(raw.GetBinary()).Decode(&account); err != nil {
		t.Fatal(err)
	}
	return account.Owner
}

// withdrawLeftover checks that the leftover receiver signs only for a token with
// a transfer fee, and gets what is left in the vault without the fees.
func withdrawLeftover(t *testing.T, payer, receiver solana.PrivateKey, params dbc.MigrationParams) {
	t.Helper()
	pool := fetchPool(t, params.Pool.Address).Data
	baseMint, program := pool.BaseMint, programOf(params.Config.Data.TokenType)
	want := accountBalance(t, pool.BaseVault) - pool.PartnerBaseFee - pool.CreatorBaseFee - pool.ProtocolBaseFee - pool.ProtocolMigrationBaseFeeAmount
	instructions, err := client.WithdrawLeftover(t.Context(), params)
	if err != nil {
		t.Fatal(err)
	}
	hasFee := params.Config.Data.TransferFeeFlag == 1
	signs := slices.ContainsFunc(instructions[len(instructions)-1].Accounts(), func(meta *solana.AccountMeta) bool {
		return meta.PublicKey == receiver.PublicKey() && meta.IsSigner
	})
	if signs != hasFee {
		t.Errorf("the leftover receiver signs: %t, want %t", signs, hasFee)
	}
	var signers []solana.PrivateKey
	if hasFee {
		signers = append(signers, receiver)
		mint, err := client.FetchMint(t.Context(), baseMint)
		if err != nil {
			t.Fatal(err)
		}
		if want, err = mint.TransferFeeConfig.NewerTransferFee.CalculatePostFeeAmount(want); err != nil {
			t.Fatal(err)
		}
	}
	send(t, payer, instructions, signers...)
	if got := tokenBalance(t, receiver.PublicKey(), baseMint, program); got != want || want == 0 {
		t.Errorf("the leftover receiver got %d, want %d", got, want)
	}
}

func TestClaimDammV1LpToken(t *testing.T) {
	feeClaimer, creator, payer := solana.NewWallet().PublicKey(), solana.NewWallet().PublicKey(), solana.NewWallet().PublicKey()
	config := dbc.Config{
		Address: solana.NewWallet().PublicKey(),
		Data:    dynamicbondingcurve.PoolConfigState{QuoteMint: solana.WrappedSol, FeeClaimer: feeClaimer},
	}
	pool := dbc.Pool{
		Address: solana.NewWallet().PublicKey(),
		Data:    dynamicbondingcurve.PoolState{Config: config.Address, BaseMint: solana.NewWallet().PublicKey(), Creator: creator},
	}
	for _, claim := range []struct {
		name  string
		build func(dbc.MigrationParams) ([]solana.Instruction, error)
		owner solana.PublicKey
	}{
		{"partner", client.ClaimPartnerDammV1LpToken, feeClaimer},
		{"creator", client.ClaimCreatorDammV1LpToken, creator},
	} {
		for _, sender := range []solana.PublicKey{{}, payer} {
			instructions, err := claim.build(dbc.MigrationParams{Pool: pool, Config: config, Payer: sender})
			if err != nil {
				t.Fatal(err)
			}
			if sender.IsZero() {
				sender = claim.owner
			}
			if len(instructions) != 2 {
				t.Fatalf("%s: %d instructions", claim.name, len(instructions))
			}
			accounts := instructions[1].Accounts()
			lpMint := accounts[3].PublicKey
			destination, _, err := solana.FindAssociatedTokenAddress(claim.owner, lpMint)
			if err != nil {
				t.Fatal(err)
			}
			if accounts[5].PublicKey != destination || accounts[6].PublicKey != claim.owner || accounts[6].IsSigner ||
				accounts[7].PublicKey != sender || !accounts[7].IsSigner {
				t.Errorf("%s: wrong accounts %v", claim.name, accounts)
			}
		}
	}
	config.Data.MigrationFeeOption = uint8(dbc.MigrationFeeOptionCustomizable)
	_, err := client.ClaimPartnerDammV1LpToken(dbc.MigrationParams{Pool: pool, Config: config})
	if !errors.Is(err, dbc.ErrInvalidParameter) {
		t.Errorf("a config without a DAMM v1 config returned %v", err)
	}
}
