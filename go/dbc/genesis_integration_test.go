//go:build integration

package dbc_test

import (
	"time"

	bin "github.com/gagliardetto/binary"
	"github.com/gagliardetto/solana-go"
	token2022 "github.com/gagliardetto/solana-go/programs/token-2022"

	"github.com/MeteoraAg/dynamic-bonding-curve-sdk/go/dbc"
	"github.com/MeteoraAg/dynamic-bonding-curve-sdk/go/dynamicbondingcurve"
)

// badgedMints have a token badge, which only Meteora can create.
var badgedMints = []solana.PrivateKey{solana.NewWallet().PrivateKey, solana.NewWallet().PrivateKey, solana.NewWallet().PrivateKey}

// rateLimitedPool is from before rate limiters were turned off for new pools.
var (
	rateLimitedConfig = solana.NewWallet().PublicKey()
	rateLimitedPool   = solana.NewWallet().PublicKey()
	rateLimitedQuote  = solana.NewWallet().PrivateKey
)

// genesisAccounts returns the accounts that the tests cannot create themselves.
func genesisAccounts() []genesisAccount {
	accounts := append(rateLimited(), claimAndMigrationAccounts()...)
	for _, mint := range badgedMints {
		address, err := dbc.FindTokenBadgeAddress(mint.PublicKey())
		if err != nil {
			panic(err)
		}
		badge := dynamicbondingcurve.TokenBadge{TokenMint: mint.PublicKey()}
		accounts = append(accounts, genesisAccount{address, dynamicbondingcurve.ProgramID, encodeBorsh(&badge)})
	}
	return accounts
}

func rateLimited() []genesisAccount {
	config, err := dbc.PreviewConfig(dbc.CreateConfigParams{
		Config:           rateLimitedConfig,
		FeeClaimer:       solana.NewWallet().PublicKey(),
		LeftoverReceiver: solana.NewWallet().PublicKey(),
		QuoteMint:        rateLimitedQuote.PublicKey(),
		Parameters:       configParameters(),
	}, dbc.TokenTypeSPL)
	if err != nil {
		panic(err)
	}
	config.Data.PoolFees.BaseFee = dynamicbondingcurve.BaseFeeConfig{
		CliffFeeNumerator: 10_000_000,
		FirstFactor:       100,
		SecondFactor:      3_600,
		ThirdFactor:       500_000_000,
		BaseFeeMode:       uint8(dbc.BaseFeeModeRateLimiter),
	}
	pool, err := dbc.PreviewPool(config, uint64(time.Now().Unix())-60)
	if err != nil {
		panic(err)
	}
	pool.BaseMint, pool.BaseVault, pool.QuoteVault = solana.NewWallet().PublicKey(), solana.NewWallet().PublicKey(), solana.NewWallet().PublicKey()
	vault := func(mint solana.PublicKey, amount uint64) []byte {
		return encodeBin(token2022.Account{Mint: mint, Owner: dbc.PoolAuthority, Amount: amount, State: token2022.AccountStateInitialized})
	}
	return []genesisAccount{
		{rateLimitedConfig, dynamicbondingcurve.ProgramID, append(dynamicbondingcurve.PoolConfigDiscriminator, encodeBorsh(config.Data)...)},
		{rateLimitedPool, dynamicbondingcurve.ProgramID, append(dynamicbondingcurve.VirtualPoolDiscriminator, encodeBorsh(pool)...)},
		{pool.BaseMint, solana.TokenProgramID, encodeBin(token2022.Mint{Supply: pool.BaseReserve, Decimals: mintDecimals, IsInitialized: true})},
		{pool.BaseVault, solana.TokenProgramID, vault(pool.BaseMint, pool.BaseReserve)},
		{pool.QuoteVault, solana.TokenProgramID, vault(config.Data.QuoteMint, 0)},
	}
}

func encodeBorsh(account any) []byte {
	data, err := bin.MarshalBorsh(account)
	if err != nil {
		panic(err)
	}
	return data
}

func encodeBin(account any) []byte {
	data, err := bin.MarshalBin(account)
	if err != nil {
		panic(err)
	}
	return data
}
