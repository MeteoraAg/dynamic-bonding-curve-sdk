package dbc

import (
	"context"
	"math"
	"slices"

	"github.com/gagliardetto/solana-go"

	"github.com/MeteoraAg/dynamic-bonding-curve-sdk/go/dynamicbondingcurve"
)

// ClaimTradingFeeParams are the parameters of [Client.ClaimPartnerTradingFee]
// and [Client.ClaimCreatorTradingFee].
type ClaimTradingFeeParams struct {
	Pool   Pool
	Config Config
	// Payer signs, and pays for the token accounts that have to be created. What
	// it pays for a wrapped SOL account goes to Receiver with the SOL. It
	// defaults to the claimer.
	Payer solana.PublicKey
	// Receiver gets the fees. It defaults to the claimer.
	Receiver solana.PublicKey
	// MaxBaseAmount and MaxQuoteAmount cap the claim. Nil claims everything.
	MaxBaseAmount, MaxQuoteAmount *uint64
}

// ClaimPartnerTradingFee builds the claim of a partner's trading fees from a
// pool. The fee claimer of the config signs. A SOL fee arrives as SOL.
func (c *Client) ClaimPartnerTradingFee(ctx context.Context, params ClaimTradingFeeParams) ([]solana.Instruction, error) {
	return c.claimTradingFee(ctx, params, params.Config.Data.FeeClaimer, partnerClaimInstruction)
}

// ClaimCreatorTradingFee builds the claim of a creator's trading fees from a
// pool. The creator of the pool signs. A SOL fee arrives as SOL.
func (c *Client) ClaimCreatorTradingFee(ctx context.Context, params ClaimTradingFeeParams) ([]solana.Instruction, error) {
	return c.claimTradingFee(ctx, params, params.Pool.Data.Creator, creatorClaimInstruction)
}

// feeClaim is what the claim instruction of either side is built from.
type feeClaim struct {
	params                    ClaimTradingFeeParams
	claimer, eventAuthority   solana.PublicKey
	baseAccount, quoteAccount solana.PublicKey
	maxBase, maxQuote         uint64
	hook                      hookAccounts
}

func (c *Client) claimTradingFee(ctx context.Context, params ClaimTradingFeeParams, claimer solana.PublicKey, instruction func(feeClaim) (solana.Instruction, error)) ([]solana.Instruction, error) {
	claimer, payer, err := signers(claimer, params.Payer)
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
	receiver := orDefault(params.Receiver, claimer)
	base, err := openTokenAccount(payer, receiver, pool.BaseMint, baseTokenProgram(config))
	if err != nil {
		return nil, err
	}
	var quote tokenAccount
	// A temporary account leaves the claimer's own wrapped SOL account as it is.
	if config.QuoteMint == solana.WrappedSol {
		quote, err = c.openSOLReceiver(ctx, payer, claimer, receiver, claimSOLSeed)
	} else {
		quote, err = openTokenAccount(payer, receiver, config.QuoteMint, quoteTokenProgram(config))
	}
	if err != nil {
		return nil, err
	}
	claim := feeClaim{
		params:         params,
		claimer:        claimer,
		eventAuthority: eventAuthority,
		baseAccount:    base.address,
		quoteAccount:   quote.address,
		maxBase:        math.MaxUint64,
		maxQuote:       math.MaxUint64,
	}
	if params.MaxBaseAmount != nil {
		claim.maxBase = *params.MaxBaseAmount
	}
	if params.MaxQuoteAmount != nil {
		claim.maxQuote = *params.MaxQuoteAmount
	}
	if params.Pool.HasTransferHook {
		claim.hook, err = c.resolveHook(ctx, params.Config, pool.BaseMint, hookTransfer{
			kind:        dynamicbondingcurve.AccountsType_TransferHookBase,
			source:      pool.BaseVault,
			destination: base.address,
			authority:   PoolAuthority,
			receiver:    receiver,
		})
		if err != nil {
			return nil, err
		}
	}
	built, err := instruction(claim)
	if err != nil {
		return nil, err
	}
	return slices.Concat(base.open, quote.open, []solana.Instruction{built}, quote.close), nil
}

func partnerClaimInstruction(claim feeClaim) (solana.Instruction, error) {
	pool, config := claim.params.Pool.Data, claim.params.Config.Data
	if claim.params.Pool.HasTransferHook {
		builder := dynamicbondingcurve.NewClaimTradingFee2InstructionBuilder().
			SetMaxAmountA(claim.maxBase).
			SetMaxAmountB(claim.maxQuote).
			SetTransferHookAccountsInfo(claim.hook.info).
			SetPoolAuthorityAccount(PoolAuthority).
			SetConfigAccount(claim.params.Config.Address).
			SetPoolAccount(claim.params.Pool.Address).
			SetTokenAAccountAccount(claim.baseAccount).
			SetTokenBAccountAccount(claim.quoteAccount).
			SetBaseVaultAccount(pool.BaseVault).
			SetQuoteVaultAccount(pool.QuoteVault).
			SetBaseMintAccount(pool.BaseMint).
			SetQuoteMintAccount(config.QuoteMint).
			SetFeeClaimerAccount(claim.claimer).
			SetTokenBaseProgramAccount(baseTokenProgram(config)).
			SetTokenQuoteProgramAccount(quoteTokenProgram(config)).
			SetEventAuthorityAccount(claim.eventAuthority).
			SetProgramAccount(dynamicbondingcurve.ProgramID)
		builder.AccountMetaSlice = append(builder.AccountMetaSlice, claim.hook.metas...)
		return builder.ValidateAndBuild()
	}
	return dynamicbondingcurve.NewClaimTradingFeeInstructionBuilder().
		SetMaxAmountA(claim.maxBase).
		SetMaxAmountB(claim.maxQuote).
		SetPoolAuthorityAccount(PoolAuthority).
		SetConfigAccount(claim.params.Config.Address).
		SetPoolAccount(claim.params.Pool.Address).
		SetTokenAAccountAccount(claim.baseAccount).
		SetTokenBAccountAccount(claim.quoteAccount).
		SetBaseVaultAccount(pool.BaseVault).
		SetQuoteVaultAccount(pool.QuoteVault).
		SetBaseMintAccount(pool.BaseMint).
		SetQuoteMintAccount(config.QuoteMint).
		SetFeeClaimerAccount(claim.claimer).
		SetTokenBaseProgramAccount(baseTokenProgram(config)).
		SetTokenQuoteProgramAccount(quoteTokenProgram(config)).
		SetEventAuthorityAccount(claim.eventAuthority).
		SetProgramAccount(dynamicbondingcurve.ProgramID).
		ValidateAndBuild()
}

func creatorClaimInstruction(claim feeClaim) (solana.Instruction, error) {
	pool, config := claim.params.Pool.Data, claim.params.Config.Data
	if claim.params.Pool.HasTransferHook {
		builder := dynamicbondingcurve.NewClaimCreatorTradingFee2InstructionBuilder().
			SetMaxBaseAmount(claim.maxBase).
			SetMaxQuoteAmount(claim.maxQuote).
			SetTransferHookAccountsInfo(claim.hook.info).
			SetPoolAuthorityAccount(PoolAuthority).
			SetPoolAccount(claim.params.Pool.Address).
			SetTokenAAccountAccount(claim.baseAccount).
			SetTokenBAccountAccount(claim.quoteAccount).
			SetBaseVaultAccount(pool.BaseVault).
			SetQuoteVaultAccount(pool.QuoteVault).
			SetBaseMintAccount(pool.BaseMint).
			SetQuoteMintAccount(config.QuoteMint).
			SetCreatorAccount(claim.claimer).
			SetTokenBaseProgramAccount(baseTokenProgram(config)).
			SetTokenQuoteProgramAccount(quoteTokenProgram(config)).
			SetEventAuthorityAccount(claim.eventAuthority).
			SetProgramAccount(dynamicbondingcurve.ProgramID)
		builder.AccountMetaSlice = append(builder.AccountMetaSlice, claim.hook.metas...)
		return builder.ValidateAndBuild()
	}
	return dynamicbondingcurve.NewClaimCreatorTradingFeeInstructionBuilder().
		SetMaxBaseAmount(claim.maxBase).
		SetMaxQuoteAmount(claim.maxQuote).
		SetPoolAuthorityAccount(PoolAuthority).
		SetPoolAccount(claim.params.Pool.Address).
		SetTokenAAccountAccount(claim.baseAccount).
		SetTokenBAccountAccount(claim.quoteAccount).
		SetBaseVaultAccount(pool.BaseVault).
		SetQuoteVaultAccount(pool.QuoteVault).
		SetBaseMintAccount(pool.BaseMint).
		SetQuoteMintAccount(config.QuoteMint).
		SetCreatorAccount(claim.claimer).
		SetTokenBaseProgramAccount(baseTokenProgram(config)).
		SetTokenQuoteProgramAccount(quoteTokenProgram(config)).
		SetEventAuthorityAccount(claim.eventAuthority).
		SetProgramAccount(dynamicbondingcurve.ProgramID).
		ValidateAndBuild()
}
