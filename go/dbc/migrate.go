package dbc

import (
	"context"
	"fmt"
	"slices"

	"github.com/gagliardetto/solana-go"

	"github.com/MeteoraAg/dynamic-bonding-curve-sdk/go/dynamicbondingcurve"
)

// The configs that pools migrate with, by their [MigrationFeeOption].
var (
	dammV1Configs = [...]solana.PublicKey{
		solana.MustPublicKeyFromBase58("8f848CEy8eY6PhJ3VcemtBDzPPSD4Vq7aJczLZ3o8MmX"),
		solana.MustPublicKeyFromBase58("HBxB8Lf14Yj8pqeJ8C4qDb5ryHL7xwpuykz31BLNYr7S"),
		solana.MustPublicKeyFromBase58("7v5vBdUQHTNeqk1HnduiXcgbvCyVEZ612HLmYkQoAkik"),
		solana.MustPublicKeyFromBase58("EkvP7d5yKxovj884d2DwmBQbrHUWRLGK6bympzrkXGja"),
		solana.MustPublicKeyFromBase58("9EZYAJrcqNWNQzP2trzZesP7XKMHA1jEomHzbRsdX8R2"),
		solana.MustPublicKeyFromBase58("8cdKo87jZU2R12KY1BUjjRPwyjgdNjLGqSGQyrDshhud"),
	}
	dammV2Configs = [...]solana.PublicKey{
		solana.MustPublicKeyFromBase58("7F6dnUcRuyM2TwR8myT1dYypFXpPSxqwKNSFNkxyNESd"),
		solana.MustPublicKeyFromBase58("2nHK1kju6XjphBLbNxpM5XRGFj7p9U8vvNzyZiha1z6k"),
		solana.MustPublicKeyFromBase58("Hv8Lmzmnju6m7kcokVKvwqz7QPmdX9XfKjJsXz8RXcjp"),
		solana.MustPublicKeyFromBase58("2c4cYd4reUYVRAB9kUUkrq55VPyy2FNQ3FDL4o12JXmq"),
		solana.MustPublicKeyFromBase58("AkmQWebAwFvWk55wBoCr5D62C6VVDTzi84NJuD9H7cFD"),
		solana.MustPublicKeyFromBase58("DbCRBj8McvPYHJG1ukj8RE15h2dCNUdTAESG49XpQ44u"),
		solana.MustPublicKeyFromBase58("A8gMrEPJkacWkcb3DGwtJwTe16HktSEfvwtuDh2MCtck"),
	}
)

// MigrationParams are the parameters of the steps that follow a complete curve.
type MigrationParams struct {
	Pool   Pool
	Config Config
	// Payer signs, and pays for the accounts that are created. Only the claims of
	// DAMM v1 LP tokens work without it.
	Payer solana.PublicKey
}

// CreateLocker builds the lock of a config's locked vesting, which moves the
// locked base tokens from the pool into an escrow for the creator. It is needed
// before the migration of a pool with locked vesting. Payer signs.
func (c *Client) CreateLocker(params MigrationParams) ([]solana.Instruction, error) {
	payer, _, err := signers(params.Payer, solana.PublicKey{})
	if err != nil {
		return nil, err
	}
	if err := checkPoolConfig(params.Pool, params.Config); err != nil {
		return nil, err
	}
	base, err := findLockerBase(params.Pool.Address)
	if err != nil {
		return nil, err
	}
	escrow, err := FindLockerAddress(params.Pool.Address)
	if err != nil {
		return nil, err
	}
	eventAuthority, err := findEventAuthority(LockerProgramID)
	if err != nil {
		return nil, err
	}
	pool, config := params.Pool.Data, params.Config.Data
	escrowToken, err := openTokenAccount(payer, escrow, pool.BaseMint, baseTokenProgram(config))
	if err != nil {
		return nil, err
	}
	create, err := dynamicbondingcurve.NewCreateLockerInstructionBuilder().
		SetVirtualPoolAccount(params.Pool.Address).
		SetConfigAccount(params.Config.Address).
		SetPoolAuthorityAccount(PoolAuthority).
		SetBaseVaultAccount(pool.BaseVault).
		SetBaseMintAccount(pool.BaseMint).
		SetBaseAccount(base).
		SetCreatorAccount(pool.Creator).
		SetEscrowAccount(escrow).
		SetEscrowTokenAccount(escrowToken.address).
		SetPayerAccount(payer).
		SetTokenProgramAccount(baseTokenProgram(config)).
		SetLockerProgramAccount(LockerProgramID).
		SetLockerEventAuthorityAccount(eventAuthority).
		SetSystemProgramAccount(solana.SystemProgramID).
		ValidateAndBuild()
	if err != nil {
		return nil, err
	}
	return append(escrowToken.open, create), nil
}

// WithdrawLeftover builds the withdrawal of the base tokens that are left after
// the migration, to the leftover receiver of the config. Payer signs. The
// receiver signs too when the token has a transfer fee.
func (c *Client) WithdrawLeftover(ctx context.Context, params MigrationParams) ([]solana.Instruction, error) {
	payer, _, err := signers(params.Payer, solana.PublicKey{})
	if err != nil {
		return nil, err
	}
	if err := checkPoolConfig(params.Pool, params.Config); err != nil {
		return nil, err
	}
	eventAuthority, err := findEventAuthority(dynamicbondingcurve.ProgramID)
	if err != nil {
		return nil, err
	}
	pool, config := params.Pool.Data, params.Config.Data
	account, err := openTokenAccount(payer, config.LeftoverReceiver, pool.BaseMint, baseTokenProgram(config))
	if err != nil {
		return nil, err
	}
	builder := dynamicbondingcurve.NewWithdrawLeftoverInstructionBuilder().
		SetPoolAuthorityAccount(PoolAuthority).
		SetConfigAccount(params.Config.Address).
		SetVirtualPoolAccount(params.Pool.Address).
		SetTokenBaseAccountAccount(account.address).
		SetBaseVaultAccount(pool.BaseVault).
		SetBaseMintAccount(pool.BaseMint).
		SetLeftoverReceiverAccount(config.LeftoverReceiver).
		SetTokenBaseProgramAccount(baseTokenProgram(config)).
		SetEventAuthorityAccount(eventAuthority).
		SetProgramAccount(dynamicbondingcurve.ProgramID)
	if TokenType(config.TokenType) == TokenTypeToken2022 {
		charged, err := c.chargesTransferFee(ctx, pool.BaseMint)
		if err != nil {
			return nil, err
		}
		if charged {
			builder.GetLeftoverReceiverAccount().SIGNER()
		}
	}
	withdraw, err := builder.ValidateAndBuild()
	if err != nil {
		return nil, err
	}
	return append(account.open, withdraw), nil
}

// chargesTransferFee tells if a Token-2022 mint charges a fee on transfers in
// the current epoch.
func (c *Client) chargesTransferFee(ctx context.Context, address solana.PublicKey) (bool, error) {
	accounts, err := c.fetchRaw(ctx, address, solana.SysVarClockPubkey)
	if err != nil {
		return false, err
	}
	mint, err := decodeMint(address, accounts[0])
	if err != nil || mint.TransferFeeConfig == nil {
		return false, err
	}
	clock, err := decodeClock(accounts[1])
	if err != nil {
		return false, err
	}
	return charges(mint.TransferFeeConfig.GetEpochFee(clock.Epoch)), nil
}

// MigrateToDammV2Params are the parameters of [Client.MigrateToDammV2].
type MigrateToDammV2Params struct {
	MigrationParams
	// FirstPositionNFTMint and SecondPositionNFTMint are the addresses of two new
	// keypairs, which sign. They become the NFTs of the positions in the new
	// pool.
	FirstPositionNFTMint, SecondPositionNFTMint solana.PublicKey
}

// MigratedPool is a DAMM v2 pool to be created by Instructions.
type MigratedPool struct {
	Pool         solana.PublicKey
	Instructions []solana.Instruction
}

// MigrateToDammV2 builds the migration of a completed pool, which moves its
// liquidity into a new DAMM v2 pool with positions for the partner and the
// creator. Payer and the two NFT mints sign. The transaction needs a higher
// compute unit limit than the default.
func (c *Client) MigrateToDammV2(params MigrateToDammV2Params) (MigratedPool, error) {
	payer, _, err := signers(params.Payer, solana.PublicKey{})
	if err != nil {
		return MigratedPool{}, err
	}
	if err := checkPoolConfig(params.Pool, params.Config); err != nil {
		return MigratedPool{}, err
	}
	first, second := params.FirstPositionNFTMint, params.SecondPositionNFTMint
	if first.IsZero() || second.IsZero() || first == second {
		return MigratedPool{}, fmt.Errorf("%w: the position NFT mints have to be two new keys", ErrInvalidParameter)
	}
	pool, config := params.Pool.Data, params.Config.Data
	dammConfig, err := migrationConfig(dammV2Configs[:], config.MigrationFeeOption)
	if err != nil {
		return MigratedPool{}, err
	}
	dammPool, err := FindDammV2PoolAddress(dammConfig, pool.BaseMint, config.QuoteMint)
	if err != nil {
		return MigratedPool{}, err
	}
	metadata, err := findAddress(dynamicbondingcurve.ProgramID, []byte("damm_v2"), params.Pool.Address[:])
	if err != nil {
		return MigratedPool{}, err
	}
	var dammAuthority, firstPosition, firstAccount, secondPosition, secondAccount, baseVault, quoteVault, eventAuthority solana.PublicKey
	for _, derived := range []struct {
		address *solana.PublicKey
		seeds   [][]byte
	}{
		{&dammAuthority, [][]byte{[]byte("pool_authority")}},
		{&firstPosition, [][]byte{[]byte("position"), first[:]}},
		{&firstAccount, [][]byte{[]byte("position_nft_account"), first[:]}},
		{&secondPosition, [][]byte{[]byte("position"), second[:]}},
		{&secondAccount, [][]byte{[]byte("position_nft_account"), second[:]}},
		{&baseVault, [][]byte{[]byte("token_vault"), pool.BaseMint[:], dammPool[:]}},
		{&quoteVault, [][]byte{[]byte("token_vault"), config.QuoteMint[:], dammPool[:]}},
		{&eventAuthority, [][]byte{[]byte("__event_authority")}},
	} {
		if *derived.address, err = findAddress(DammV2ProgramID, derived.seeds...); err != nil {
			return MigratedPool{}, err
		}
	}
	builder := dynamicbondingcurve.NewMigrationDammV2InstructionBuilder().
		SetVirtualPoolAccount(params.Pool.Address).
		SetMigrationMetadataAccount(metadata).
		SetConfigAccount(params.Config.Address).
		SetPoolAuthorityAccount(PoolAuthority).
		SetPoolAccount(dammPool).
		SetFirstPositionNftMintAccount(first).
		SetFirstPositionAccount(firstPosition).
		SetFirstPositionNftAccountAccount(firstAccount).
		SetSecondPositionNftMintAccount(second).
		SetSecondPositionAccount(secondPosition).
		SetSecondPositionNftAccountAccount(secondAccount).
		SetDammPoolAuthorityAccount(dammAuthority).
		SetAmmProgramAccount(DammV2ProgramID).
		SetBaseMintAccount(pool.BaseMint).
		SetQuoteMintAccount(config.QuoteMint).
		SetTokenAVaultAccount(baseVault).
		SetTokenBVaultAccount(quoteVault).
		SetBaseVaultAccount(pool.BaseVault).
		SetQuoteVaultAccount(pool.QuoteVault).
		SetPayerAccount(payer).
		SetTokenBaseProgramAccount(baseTokenProgram(config)).
		SetTokenQuoteProgramAccount(quoteTokenProgram(config)).
		SetToken2022ProgramAccount(solana.Token2022ProgramID).
		SetDammEventAuthorityAccount(eventAuthority).
		SetSystemProgramAccount(solana.SystemProgramID)
	builder.AccountMetaSlice = append(builder.AccountMetaSlice, solana.Meta(dammConfig))
	migrate, err := builder.ValidateAndBuild()
	if err != nil {
		return MigratedPool{}, err
	}
	return MigratedPool{Pool: dammPool, Instructions: []solana.Instruction{migrate}}, nil
}

// ClaimPartnerDammV1LpToken builds the claim of a partner's LP tokens of a pool
// that migrated to DAMM v1. Payer, by default the fee claimer of the config,
// signs, and the tokens move to the fee claimer.
func (c *Client) ClaimPartnerDammV1LpToken(params MigrationParams) ([]solana.Instruction, error) {
	return claimDammV1LpToken(params, params.Config.Data.FeeClaimer)
}

// ClaimCreatorDammV1LpToken builds the claim of a creator's LP tokens of a pool
// that migrated to DAMM v1. Payer, by default the creator of the pool, signs,
// and the tokens move to the creator.
func (c *Client) ClaimCreatorDammV1LpToken(params MigrationParams) ([]solana.Instruction, error) {
	return claimDammV1LpToken(params, params.Pool.Data.Creator)
}

func claimDammV1LpToken(params MigrationParams, owner solana.PublicKey) ([]solana.Instruction, error) {
	owner, payer, err := signers(owner, params.Payer)
	if err != nil {
		return nil, err
	}
	if err := checkPoolConfig(params.Pool, params.Config); err != nil {
		return nil, err
	}
	dammConfig, err := migrationConfig(dammV1Configs[:], params.Config.Data.MigrationFeeOption)
	if err != nil {
		return nil, err
	}
	high, low := orderMints(params.Pool.Data.BaseMint, params.Config.Data.QuoteMint)
	dammPool, err := findAddress(DammV1ProgramID, high[:], low[:], dammConfig[:])
	if err != nil {
		return nil, err
	}
	lpMint, err := findAddress(DammV1ProgramID, []byte("lp_mint"), dammPool[:])
	if err != nil {
		return nil, err
	}
	metadata, err := FindDammV1MigrationMetadataAddress(params.Pool.Address)
	if err != nil {
		return nil, err
	}
	source, _, err := solana.FindAssociatedTokenAddress(PoolAuthority, lpMint)
	if err != nil {
		return nil, err
	}
	destination, err := openTokenAccount(payer, owner, lpMint, solana.TokenProgramID)
	if err != nil {
		return nil, err
	}
	claim, err := dynamicbondingcurve.NewMigrateMeteoraDammClaimLpTokenInstructionBuilder().
		SetVirtualPoolAccount(params.Pool.Address).
		SetMigrationMetadataAccount(metadata).
		SetPoolAuthorityAccount(PoolAuthority).
		SetLpMintAccount(lpMint).
		SetSourceTokenAccount(source).
		SetDestinationTokenAccount(destination.address).
		SetOwnerAccount(owner).
		SetSenderAccount(payer).
		SetTokenProgramAccount(solana.TokenProgramID).
		ValidateAndBuild()
	if err != nil {
		return nil, err
	}
	return slices.Concat(destination.open, []solana.Instruction{claim}), nil
}

func migrationConfig(configs []solana.PublicKey, option uint8) (solana.PublicKey, error) {
	if int(option) >= len(configs) {
		return solana.PublicKey{}, fmt.Errorf("%w: no migration config for fee option %d", ErrInvalidParameter, option)
	}
	return configs[option], nil
}
