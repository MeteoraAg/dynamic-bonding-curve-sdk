package dbc

import (
	"bytes"

	"github.com/gagliardetto/solana-go"

	"github.com/MeteoraAg/dynamic-bonding-curve-sdk/go/dynamicbondingcurve"
)

// FindPoolAddress returns the address of the pool that config creates for a base
// mint.
func FindPoolAddress(config, baseMint, quoteMint solana.PublicKey) (solana.PublicKey, error) {
	high, low := orderMints(baseMint, quoteMint)
	return findAddress(dynamicbondingcurve.ProgramID, []byte("pool"), config[:], high[:], low[:])
}

// FindTokenVaultAddress returns the address of a pool's vault for one of its
// mints.
func FindTokenVaultAddress(pool, mint solana.PublicKey) (solana.PublicKey, error) {
	return findAddress(dynamicbondingcurve.ProgramID, []byte("token_vault"), mint[:], pool[:])
}

// FindPoolMetadataAddress returns the address of a pool's metadata.
func FindPoolMetadataAddress(pool solana.PublicKey) (solana.PublicKey, error) {
	return findAddress(dynamicbondingcurve.ProgramID, []byte("virtual_pool_metadata"), pool[:])
}

// FindPartnerMetadataAddress returns the address of the metadata of a config's
// fee claimer.
func FindPartnerMetadataAddress(feeClaimer solana.PublicKey) (solana.PublicKey, error) {
	return findAddress(dynamicbondingcurve.ProgramID, []byte("partner_metadata"), feeClaimer[:])
}

// FindTokenBadgeAddress returns the address of a quote mint's badge.
func FindTokenBadgeAddress(mint solana.PublicKey) (solana.PublicKey, error) {
	return findAddress(dynamicbondingcurve.ProgramID, []byte("token_badge"), mint[:])
}

// FindLockerAddress returns the address of the locker that holds the locked base
// tokens of a pool.
func FindLockerAddress(pool solana.PublicKey) (solana.PublicKey, error) {
	base, err := findLockerBase(pool)
	if err != nil {
		return solana.PublicKey{}, err
	}
	return findAddress(LockerProgramID, []byte("escrow"), base[:])
}

// findLockerBase returns the key that the program creates a pool's locker with.
func findLockerBase(pool solana.PublicKey) (solana.PublicKey, error) {
	return findAddress(dynamicbondingcurve.ProgramID, []byte("base_locker"), pool[:])
}

// FindDammV1MigrationMetadataAddress returns the address of the record of a
// pool's migration to DAMM v1.
func FindDammV1MigrationMetadataAddress(pool solana.PublicKey) (solana.PublicKey, error) {
	return findAddress(dynamicbondingcurve.ProgramID, []byte("meteora"), pool[:])
}

// FindDammV2PoolAddress returns the address of the DAMM v2 pool that a pool
// migrates to with a DAMM v2 config.
func FindDammV2PoolAddress(dammConfig, baseMint, quoteMint solana.PublicKey) (solana.PublicKey, error) {
	high, low := orderMints(baseMint, quoteMint)
	return findAddress(DammV2ProgramID, []byte("pool"), dammConfig[:], high[:], low[:])
}

func findEventAuthority(program solana.PublicKey) (solana.PublicKey, error) {
	return findAddress(program, []byte("__event_authority"))
}

func findMintMetadata(mint solana.PublicKey) (solana.PublicKey, error) {
	return findAddress(metaplexProgramID, []byte("metadata"), metaplexProgramID[:], mint[:])
}

func findAddress(program solana.PublicKey, seeds ...[]byte) (solana.PublicKey, error) {
	address, _, err := solana.FindProgramAddress(seeds, program)
	return address, err
}

func orderMints(a, b solana.PublicKey) (high, low solana.PublicKey) {
	if bytes.Compare(a[:], b[:]) > 0 {
		return a, b
	}
	return b, a
}
