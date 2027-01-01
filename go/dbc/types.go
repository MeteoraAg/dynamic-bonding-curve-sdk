package dbc

import (
	"github.com/gagliardetto/solana-go"

	"github.com/MeteoraAg/dynamic-bonding-curve-sdk/go/dynamicbondingcurve"
)

// Pool is a pool and the address it was read from.
type Pool struct {
	Address solana.PublicKey
	Data    dynamicbondingcurve.PoolState
	// HasTransferHook is set for a pool from a config with a transfer hook.
	HasTransferHook bool
}

// Config is a config and the address it was read from.
type Config struct {
	Address solana.PublicKey
	Data    dynamicbondingcurve.PoolConfigState
	// TransferHookProgram is the transfer hook of the base tokens. It is zero
	// for a config without one.
	TransferHookProgram solana.PublicKey
}

// ActivationType is the unit of a pool's activation point and fee schedule.
type ActivationType uint8

const (
	ActivationTypeSlot ActivationType = iota
	ActivationTypeTimestamp
)

// TokenType is the token program of a mint.
type TokenType uint8

const (
	TokenTypeSPL TokenType = iota
	TokenTypeToken2022
)

// CollectFeeMode is the token that a pool collects its fees in.
type CollectFeeMode uint8

const (
	CollectFeeModeQuoteToken CollectFeeMode = iota
	// CollectFeeModeOutputToken collects in the token that leaves the pool.
	CollectFeeModeOutputToken
)

// BaseFeeMode is how a pool's base fee moves.
type BaseFeeMode uint8

const (
	// BaseFeeModeFeeSchedulerLinear lowers the fee by a fixed step per period
	// after activation. A schedule without periods is a fixed fee.
	BaseFeeModeFeeSchedulerLinear BaseFeeMode = iota
	// BaseFeeModeFeeSchedulerExponential lowers the fee by a fixed share per
	// period after activation.
	BaseFeeModeFeeSchedulerExponential
	// BaseFeeModeRateLimiter raises the fee with the size of a buy. Only
	// existing configs have it.
	BaseFeeModeRateLimiter
)

// SwapMode is how a swap treats its amount.
type SwapMode uint8

const (
	SwapModeExactIn SwapMode = iota
	// SwapModePartialFill takes as much of the input as the curve can fill.
	SwapModePartialFill
	SwapModeExactOut
)

// TokenAuthority is who can change a base token after its launch.
type TokenAuthority uint8

const (
	TokenAuthorityCreatorUpdate TokenAuthority = iota
	TokenAuthorityImmutable
	TokenAuthorityPartnerUpdate
	// TokenAuthorityCreatorUpdateAndMint and TokenAuthorityPartnerUpdateAndMint
	// need a config with a transfer hook.
	TokenAuthorityCreatorUpdateAndMint
	TokenAuthorityPartnerUpdateAndMint
)

// MigrationOption is the program that a pool migrates to.
type MigrationOption uint8

const (
	// MigrationOptionDammV1 is only found in existing configs.
	MigrationOptionDammV1 MigrationOption = iota
	MigrationOptionDammV2
)

// MigrationFeeOption is the trading fee of the migrated pool.
type MigrationFeeOption uint8

const (
	MigrationFeeOptionFixedBps25 MigrationFeeOption = iota
	MigrationFeeOptionFixedBps30
	MigrationFeeOptionFixedBps100
	MigrationFeeOptionFixedBps200
	MigrationFeeOptionFixedBps400
	MigrationFeeOptionFixedBps600
	// MigrationFeeOptionCustomizable takes the fee from the config.
	MigrationFeeOptionCustomizable
)

// MigrationProgress is how far a pool is on its way to DAMM v2.
type MigrationProgress uint8

const (
	MigrationProgressPreBondingCurve MigrationProgress = iota
	// MigrationProgressPostBondingCurve is a pool with a complete curve whose
	// locked tokens have no locker yet.
	MigrationProgressPostBondingCurve
	// MigrationProgressLockedVesting is a pool that is ready to migrate.
	MigrationProgressLockedVesting
	MigrationProgressCreatedPool
)

// MigratedCollectFeeMode is the token that the migrated pool collects its fees
// in.
type MigratedCollectFeeMode uint8

const (
	MigratedCollectFeeModeQuoteToken MigratedCollectFeeMode = iota
	// MigratedCollectFeeModeOutputToken collects in the token that leaves the
	// pool.
	MigratedCollectFeeModeOutputToken
	// MigratedCollectFeeModeCompounding collects in the quote token and adds a
	// share of the fee to the pool's liquidity.
	MigratedCollectFeeModeCompounding
)

// MigratedBaseFeeMode is how the base fee of the migrated pool moves.
type MigratedBaseFeeMode uint8

const (
	// MigratedBaseFeeModeFixed is a fixed fee. The program takes 1 for it too.
	MigratedBaseFeeModeFixed            MigratedBaseFeeMode = 0
	migratedBaseFeeModeFixedExponential MigratedBaseFeeMode = 1
	// MigratedBaseFeeModeMarketCapSchedulerLinear lowers the fee by a fixed step
	// each time the sqrt price rises by a fixed share of the initial one.
	MigratedBaseFeeModeMarketCapSchedulerLinear MigratedBaseFeeMode = 3
	// MigratedBaseFeeModeMarketCapSchedulerExponential lowers the fee by a fixed
	// share each time the sqrt price rises by a fixed share of the initial one.
	MigratedBaseFeeModeMarketCapSchedulerExponential MigratedBaseFeeMode = 4
)

// TransferFeeWithheldAuthority is who can withdraw the transfer fees of a base
// token.
type TransferFeeWithheldAuthority uint8

const (
	TransferFeeWithheldAuthorityPartner TransferFeeWithheldAuthority = iota
	TransferFeeWithheldAuthorityCreator
)

// MigratedTransferFeeAuthority is what happens to the transfer fee of a base
// token on migration.
type MigratedTransferFeeAuthority uint8

const (
	// MigratedTransferFeeAuthorityImmutable keeps the fee for good.
	MigratedTransferFeeAuthorityImmutable MigratedTransferFeeAuthority = iota
	// MigratedTransferFeeAuthorityRevokeZeroFee sets the fee to 0 for good.
	MigratedTransferFeeAuthorityRevokeZeroFee
	// MigratedTransferFeeAuthorityCreator and
	// MigratedTransferFeeAuthorityPartner keep the fee and let the creator or
	// the partner change it.
	MigratedTransferFeeAuthorityCreator
	MigratedTransferFeeAuthorityPartner
)
