//go:build integration

package dbc_test

import (
	"bytes"
	"testing"

	bin "github.com/gagliardetto/binary"
	"github.com/gagliardetto/solana-go"
	associatedtokenaccount "github.com/gagliardetto/solana-go/programs/associated-token-account"

	"github.com/MeteoraAg/dynamic-bonding-curve-sdk/go/dbc"
	"github.com/MeteoraAg/dynamic-bonding-curve-sdk/go/dynamicbondingcurve"
)

// hookProgram is a transfer hook that counts the transfers of a token.
var hookProgram = solana.MustPublicKeyFromBase58("EBZDYx7599krFc4m2govwBdZcicr4GgepqC78m71nsHS")

const migrationThreshold = 10 * solana.LAMPORTS_PER_SOL

// configParameters returns a config for a token with 6 decimals, which sells
// most of it for 10 of the quote token.
func configParameters() dynamicbondingcurve.ConfigParameters {
	return dynamicbondingcurve.ConfigParameters{
		PoolFees: dynamicbondingcurve.PoolFeeParameters{
			BaseFee: dynamicbondingcurve.BaseFeeParameters{CliffFeeNumerator: dbc.FeeDenominator / 100},
		},
		MigrationOption:            uint8(dbc.MigrationOptionDammV2),
		MigrationFeeOption:         uint8(dbc.MigrationFeeOptionFixedBps100),
		ActivationType:             uint8(dbc.ActivationTypeTimestamp),
		TokenDecimal:               mintDecimals,
		PartnerLiquidityPercentage: 20,
		PartnerPermanentLockedLiquidityPercentage: 30,
		CreatorLiquidityPercentage:                20,
		CreatorPermanentLockedLiquidityPercentage: 30,
		CreatorTradingFeePercentage:               40,
		MigrationQuoteThreshold:                   migrationThreshold,
		SqrtStartPrice:                            bin.Uint128{Lo: 35_000_000_000_000_000},
		Curve: []dynamicbondingcurve.LiquidityDistributionParameters{
			{SqrtPrice: bin.Uint128{Lo: 50_000_000_000_000_000}, Liquidity: bin.Uint128{Hi: 5_421_010_862_427}},
			{SqrtPrice: bin.Uint128{Lo: 90_000_000_000_000_000}, Liquidity: bin.Uint128{Hi: 8_131_516_293_641}},
		},
	}
}

func dynamicFee() *dynamicbondingcurve.DynamicFeeParameters {
	return &dynamicbondingcurve.DynamicFeeParameters{
		BinStep:                  1,
		BinStepU128:              bin.Uint128{Lo: 1_844_674_407_370_955},
		FilterPeriod:             10,
		DecayPeriod:              120,
		ReductionFactor:          5_000,
		MaxVolatilityAccumulator: 14_460_000,
		VariableFeeControl:       956,
	}
}

// fixedSupply gives a config what one with a transfer fee needs.
func fixedSupply(p *dynamicbondingcurve.ConfigParameters) {
	const supply = 10_000_000_000_000_000
	p.TokenSupply = &dynamicbondingcurve.TokenSupplyParams{PreMigrationTokenSupply: supply, PostMigrationTokenSupply: supply}
	p.MigrationFeeOption = uint8(dbc.MigrationFeeOptionCustomizable)
	p.MigratedPoolFee = dynamicbondingcurve.MigratedPoolFee{
		CollectFeeMode: uint8(dbc.MigratedCollectFeeModeCompounding),
		PoolFeeBps:     100,
	}
	p.CompoundingFeeBps = 5_000
}

// scaleDown makes a config take 10,000 times less. hookProgram rejects large
// transfers.
func scaleDown(p *dynamicbondingcurve.ConfigParameters) {
	p.MigrationQuoteThreshold /= 10_000
	for i := range p.Curve {
		p.Curve[i].Liquidity.Hi /= 10_000
	}
}

// tokenKinds set up a config for each kind of base token.
var tokenKinds = map[string]func(*dbc.CreateConfigParams){
	"SPL token": func(*dbc.CreateConfigParams) {},
	"transfer fee": func(p *dbc.CreateConfigParams) {
		fixedSupply(&p.Parameters)
		p.Parameters.TokenType = uint8(dbc.TokenTypeToken2022)
		p.TransferFee = &dynamicbondingcurve.TransferFeeParameters{TransferFeeBasisPoints: 137}
	},
	"transfer hook": func(p *dbc.CreateConfigParams) {
		p.Parameters.TokenType = uint8(dbc.TokenTypeToken2022)
		p.TransferHookProgram = hookProgram
		scaleDown(&p.Parameters)
	},
}

// createConfig creates a config for SOL with partner as the fee claimer. change
// can adjust the parameters.
func createConfig(t *testing.T, partner solana.PrivateKey, change func(*dbc.CreateConfigParams)) dbc.Config {
	t.Helper()
	key := solana.NewWallet().PrivateKey
	params := dbc.CreateConfigParams{
		Config:           key.PublicKey(),
		Payer:            partner.PublicKey(),
		FeeClaimer:       partner.PublicKey(),
		LeftoverReceiver: partner.PublicKey(),
		QuoteMint:        solana.WrappedSol,
		Parameters:       configParameters(),
	}
	if change != nil {
		change(&params)
	}
	config, err := client.CreateConfig(t.Context(), params)
	if err != nil {
		t.Fatal(err)
	}
	send(t, partner, config.Instructions, key)
	stored := fetchConfig(t, key.PublicKey())
	if !bytes.Equal(encodeBorsh(config.Config), encodeBorsh(stored)) {
		t.Fatalf("CreateConfig returned\n%+v\nbut the program stored\n%+v", config.Config, stored)
	}
	return stored
}

// createPool launches a token from a config. The setup of a transfer hook runs
// after the creation.
func createPool(t *testing.T, creator solana.PrivateKey, config dbc.Config) dbc.Pool {
	t.Helper()
	mint := solana.NewWallet().PrivateKey
	pool, err := client.CreatePool(t.Context(), dbc.CreatePoolParams{
		Config:   config,
		BaseMint: mint.PublicKey(),
		Creator:  creator.PublicKey(),
		Name:     "Token",
		Symbol:   "TKN",
		URI:      "https://example.com/token.json",
	})
	if err != nil {
		t.Fatal(err)
	}
	instructions := pool.Instructions
	if !config.TransferHookProgram.IsZero() {
		instructions = append(instructions, hookSetup(t, creator.PublicKey(), mint.PublicKey()))
	}
	send(t, creator, instructions, mint)
	return fetchPool(t, pool.Pool)
}

// hookSetup returns the instruction that makes the accounts of hookProgram for a
// mint.
func hookSetup(t *testing.T, payer, mint solana.PublicKey) solana.Instruction {
	t.Helper()
	return solana.NewInstruction(hookProgram, solana.AccountMetaSlice{
		solana.Meta(payer).WRITE().SIGNER(),
		solana.Meta(extraMetasAddress(t, hookProgram, mint)).WRITE(),
		solana.Meta(mint),
		solana.Meta(hookCounter(t, mint)).WRITE(),
		solana.Meta(solana.Token2022ProgramID),
		solana.Meta(associatedtokenaccount.ProgramID),
		solana.Meta(solana.SystemProgramID),
	}, []byte{92, 197, 174, 197, 41, 124, 19, 3})
}

func hookCounter(t *testing.T, mint solana.PublicKey) solana.PublicKey {
	t.Helper()
	address, _, err := solana.FindProgramAddress([][]byte{[]byte("counter"), mint[:]}, hookProgram)
	if err != nil {
		t.Fatal(err)
	}
	return address
}
