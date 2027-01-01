package dbc

import (
	"math/big"

	"github.com/gagliardetto/solana-go"
)

const (
	// BasisPointMax is 100% in basis points.
	BasisPointMax = 10_000
	// FeeDenominator is 100% in the unit of a fee numerator.
	FeeDenominator = 1_000_000_000
	// MinFeeNumerator and MaxFeeNumerator bound the trading fee of a pool: 0.25%
	// and 99%.
	MinFeeNumerator = 2_500_000
	MaxFeeNumerator = 990_000_000

	// MaxCurvePoints is how many points the curve of a new config can have.
	MaxCurvePoints = 16

	// maxMultipleAccounts is how many accounts an RPC returns in one request.
	maxMultipleAccounts = 100
)

var (
	minSqrtPrice = big.NewInt(4_295_048_016)
	maxSqrtPrice = mustBigInt("79226673521066979257578248091")
)

// MinSqrtPrice returns the lowest sqrt price of a base token, as Q64.64.
func MinSqrtPrice() *big.Int { return new(big.Int).Set(minSqrtPrice) }

// MaxSqrtPrice returns the highest sqrt price of a base token, as Q64.64.
func MaxSqrtPrice() *big.Int { return new(big.Int).Set(maxSqrtPrice) }

var (
	// PoolAuthority owns the vaults of every pool.
	PoolAuthority = solana.MustPublicKeyFromBase58("FhVo3mqL8PW5pH5U2CN4XE33DokiyZnUwuGpH2hmHLuM")

	// DammV2ProgramID is the program that pools migrate to.
	DammV2ProgramID = solana.MustPublicKeyFromBase58("cpamdpZCGKUy5JxQXB4dcpGPiikHawvSWAd6mEn1sGG")
	// DammV1ProgramID is the program that older pools migrated to.
	DammV1ProgramID = solana.MustPublicKeyFromBase58("Eo7WjKq67rjJQSZxS6z3YkapzY3eMj6Xy8X5EQVn5UaB")
	// LockerProgramID is the program that holds locked base tokens.
	LockerProgramID = solana.MustPublicKeyFromBase58("LocpQgucEQHbqNABEYvBvwoxCPsSbG91A1QaQhQQqjn")

	// wrappedSolToken2022 is the Token-2022 mint of wrapped SOL, which configs
	// cannot have.
	wrappedSolToken2022 = solana.MustPublicKeyFromBase58("9pan9bMn5HatX4EJdBwg9VgCa7Uz5HL8N1m5D3NdXejP")

	metaplexProgramID = solana.MustPublicKeyFromBase58("metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s")
)

func mustBigInt(s string) *big.Int {
	x, ok := new(big.Int).SetString(s, 10)
	if !ok {
		panic("invalid integer " + s)
	}
	return x
}
