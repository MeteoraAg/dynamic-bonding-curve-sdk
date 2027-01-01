package dbc

import (
	"fmt"
	"slices"

	"github.com/gagliardetto/solana-go"

	"github.com/MeteoraAg/dynamic-bonding-curve-sdk/go/dynamicbondingcurve"
)

// WithdrawParams are the parameters of the withdrawals of surplus and migration
// fee. When the quote token is SOL, the signer's wrapped SOL account is closed at
// the end, with any balance it held.
type WithdrawParams struct {
	Pool   Pool
	Config Config
	// Payer signs, and pays for the token account if it has to be created. It
	// defaults to the side that withdraws.
	Payer solana.PublicKey
}

// PartnerWithdrawSurplus builds the withdrawal of a partner's share of the quote
// tokens that a pool raised above its threshold. The fee claimer of the config
// signs and receives them, SOL as SOL.
func (c *Client) PartnerWithdrawSurplus(params WithdrawParams) ([]solana.Instruction, error) {
	feeClaimer := params.Config.Data.FeeClaimer
	return buildWithdrawal(params, feeClaimer, func(account, eventAuthority solana.PublicKey) (solana.Instruction, error) {
		return dynamicbondingcurve.NewPartnerWithdrawSurplusInstructionBuilder().
			SetPoolAuthorityAccount(PoolAuthority).
			SetConfigAccount(params.Config.Address).
			SetVirtualPoolAccount(params.Pool.Address).
			SetTokenQuoteAccountAccount(account).
			SetQuoteVaultAccount(params.Pool.Data.QuoteVault).
			SetQuoteMintAccount(params.Config.Data.QuoteMint).
			SetFeeClaimerAccount(feeClaimer).
			SetTokenQuoteProgramAccount(quoteTokenProgram(params.Config.Data)).
			SetEventAuthorityAccount(eventAuthority).
			SetProgramAccount(dynamicbondingcurve.ProgramID).
			ValidateAndBuild()
	})
}

// CreatorWithdrawSurplus builds the withdrawal of a creator's share of the quote
// tokens that a pool raised above its threshold. The creator of the pool signs
// and receives them, SOL as SOL.
func (c *Client) CreatorWithdrawSurplus(params WithdrawParams) ([]solana.Instruction, error) {
	creator := params.Pool.Data.Creator
	return buildWithdrawal(params, creator, func(account, eventAuthority solana.PublicKey) (solana.Instruction, error) {
		return dynamicbondingcurve.NewCreatorWithdrawSurplusInstructionBuilder().
			SetPoolAuthorityAccount(PoolAuthority).
			SetConfigAccount(params.Config.Address).
			SetVirtualPoolAccount(params.Pool.Address).
			SetTokenQuoteAccountAccount(account).
			SetQuoteVaultAccount(params.Pool.Data.QuoteVault).
			SetQuoteMintAccount(params.Config.Data.QuoteMint).
			SetCreatorAccount(creator).
			SetTokenQuoteProgramAccount(quoteTokenProgram(params.Config.Data)).
			SetEventAuthorityAccount(eventAuthority).
			SetProgramAccount(dynamicbondingcurve.ProgramID).
			ValidateAndBuild()
	})
}

// PartnerWithdrawMigrationFee builds the withdrawal of a partner's share of the
// migration fee. The fee claimer of the config signs and receives it, SOL as
// SOL.
func (c *Client) PartnerWithdrawMigrationFee(params WithdrawParams) ([]solana.Instruction, error) {
	return withdrawMigrationFee(params, params.Config.Data.FeeClaimer, 0)
}

// CreatorWithdrawMigrationFee builds the withdrawal of a creator's share of the
// migration fee. The creator of the pool signs and receives it, SOL as SOL.
func (c *Client) CreatorWithdrawMigrationFee(params WithdrawParams) ([]solana.Instruction, error) {
	return withdrawMigrationFee(params, params.Pool.Data.Creator, 1)
}

func withdrawMigrationFee(params WithdrawParams, sender solana.PublicKey, flag uint8) ([]solana.Instruction, error) {
	return buildWithdrawal(params, sender, func(account, eventAuthority solana.PublicKey) (solana.Instruction, error) {
		return dynamicbondingcurve.NewWithdrawMigrationFeeInstructionBuilder().
			SetFlag(flag).
			SetPoolAuthorityAccount(PoolAuthority).
			SetConfigAccount(params.Config.Address).
			SetVirtualPoolAccount(params.Pool.Address).
			SetTokenQuoteAccountAccount(account).
			SetQuoteVaultAccount(params.Pool.Data.QuoteVault).
			SetQuoteMintAccount(params.Config.Data.QuoteMint).
			SetSenderAccount(sender).
			SetTokenQuoteProgramAccount(quoteTokenProgram(params.Config.Data)).
			SetEventAuthorityAccount(eventAuthority).
			SetProgramAccount(dynamicbondingcurve.ProgramID).
			ValidateAndBuild()
	})
}

// buildWithdrawal wraps a withdrawal of quote tokens to the signer's own account.
func buildWithdrawal(params WithdrawParams, signer solana.PublicKey, instruction func(account, eventAuthority solana.PublicKey) (solana.Instruction, error)) ([]solana.Instruction, error) {
	signer, payer, err := signers(signer, params.Payer)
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
	account, err := openTokenAccount(payer, signer, params.Config.Data.QuoteMint, quoteTokenProgram(params.Config.Data))
	if err != nil {
		return nil, err
	}
	withdraw, err := instruction(account.address, eventAuthority)
	if err != nil {
		return nil, err
	}
	return slices.Concat(account.open, []solana.Instruction{withdraw}, account.close), nil
}

// ClaimPartnerPoolCreationFeeParams are the parameters of
// [Client.ClaimPartnerPoolCreationFee].
type ClaimPartnerPoolCreationFeeParams struct {
	Pool   Pool
	Config Config
	// Receiver gets the SOL. It defaults to the fee claimer.
	Receiver solana.PublicKey
}

// ClaimPartnerPoolCreationFee builds the claim of a partner's share of the fee
// that the creation of a pool charged. The fee claimer of the config signs, and
// the SOL moves from the pool to the receiver.
func (c *Client) ClaimPartnerPoolCreationFee(params ClaimPartnerPoolCreationFeeParams) ([]solana.Instruction, error) {
	feeClaimer, _, err := signers(params.Config.Data.FeeClaimer, solana.PublicKey{})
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
	claim, err := dynamicbondingcurve.NewClaimPartnerPoolCreationFeeInstructionBuilder().
		SetConfigAccount(params.Config.Address).
		SetPoolAccount(params.Pool.Address).
		SetFeeClaimerAccount(feeClaimer).
		SetFeeReceiverAccount(orDefault(params.Receiver, feeClaimer)).
		SetEventAuthorityAccount(eventAuthority).
		SetProgramAccount(dynamicbondingcurve.ProgramID).
		ValidateAndBuild()
	if err != nil {
		return nil, err
	}
	return []solana.Instruction{claim}, nil
}

// TransferPoolCreatorParams are the parameters of [Client.TransferPoolCreator].
type TransferPoolCreatorParams struct {
	Pool       Pool
	NewCreator solana.PublicKey
}

// TransferPoolCreator builds the handover of a pool to a new creator, who gets
// what the creator has not claimed yet. The current creator signs. Authorities
// over the token and its metadata do not move.
func (c *Client) TransferPoolCreator(params TransferPoolCreatorParams) ([]solana.Instruction, error) {
	creator, _, err := signers(params.Pool.Data.Creator, solana.PublicKey{})
	if err != nil {
		return nil, err
	}
	if params.NewCreator.IsZero() || params.NewCreator == creator {
		return nil, fmt.Errorf("%w: new creator is not set or is the creator", ErrInvalidParameter)
	}
	migration, err := FindDammV1MigrationMetadataAddress(params.Pool.Address)
	if err != nil {
		return nil, err
	}
	eventAuthority, err := findEventAuthority(dynamicbondingcurve.ProgramID)
	if err != nil {
		return nil, err
	}
	builder := dynamicbondingcurve.NewTransferPoolCreatorInstructionBuilder().
		SetVirtualPoolAccount(params.Pool.Address).
		SetConfigAccount(params.Pool.Data.Config).
		SetCreatorAccount(creator).
		SetNewCreatorAccount(params.NewCreator).
		SetEventAuthorityAccount(eventAuthority).
		SetProgramAccount(dynamicbondingcurve.ProgramID)
	// The program reads it for a pool that migrated to DAMM v1.
	builder.AccountMetaSlice = append(builder.AccountMetaSlice, solana.Meta(migration))
	transfer, err := builder.ValidateAndBuild()
	if err != nil {
		return nil, err
	}
	return []solana.Instruction{transfer}, nil
}
