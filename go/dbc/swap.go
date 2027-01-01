package dbc

import (
	"context"
	"fmt"
	"slices"

	"github.com/gagliardetto/solana-go"

	"github.com/MeteoraAg/dynamic-bonding-curve-sdk/go/dynamicbondingcurve"
)

// SwapParams are the parameters of [Client.Swap].
type SwapParams struct {
	Pool   Pool
	Config Config
	// Owner signs, and the input comes from its token account.
	Owner solana.PublicKey
	// Payer signs, and pays for the token accounts that have to be created. What
	// it pays for a wrapped SOL account goes to whoever gets the SOL from it. It
	// defaults to Owner.
	Payer solana.PublicKey
	// Receiver gets the output. It defaults to Owner.
	Receiver solana.PublicKey
	// SwapBaseForQuote sells the base token. The default is a buy.
	SwapBaseForQuote bool
	Mode             SwapMode
	// Amount is the input of an exact-in or partial-fill swap, and the output of
	// an exact-out swap.
	Amount uint64
	// Threshold is the least output to accept, or the most input to pay in an
	// exact-out swap.
	Threshold uint64
	// ReferralTokenAccount receives the referral share of the fee, in the token
	// that the fee is paid in. Optional.
	ReferralTokenAccount solana.PublicKey
}

// Swap builds a swap. When the quote token is SOL, the output arrives as SOL,
// and the owner's wrapped SOL account is closed at the end, with any balance it
// held.
func (c *Client) Swap(ctx context.Context, params SwapParams) ([]solana.Instruction, error) {
	owner, payer, err := signers(params.Owner, params.Payer)
	if err != nil {
		return nil, err
	}
	params.Payer, params.Receiver = payer, orDefault(params.Receiver, owner)
	pool := params.Pool.Data
	if err := checkPoolConfig(params.Pool, params.Config); err != nil {
		return nil, err
	}
	accounts, err := c.openSwapAccounts(ctx, params)
	if err != nil {
		return nil, err
	}
	var hook hookAccounts
	if params.Pool.HasTransferHook {
		if hook, err = c.resolveHook(ctx, params.Config, pool.BaseMint, params.hookTransfers(accounts)...); err != nil {
			return nil, err
		}
	}
	return buildSwap(params, accounts, hook)
}

type swapAccounts struct{ input, output tokenAccount }

func (c *Client) openSwapAccounts(ctx context.Context, params SwapParams) (swapAccounts, error) {
	var accounts swapAccounts
	baseMint, baseProgram := params.Pool.Data.BaseMint, baseTokenProgram(params.Config.Data)
	quoteMint, quoteProgram := params.Config.Data.QuoteMint, quoteTokenProgram(params.Config.Data)
	maxInput := params.Amount
	if params.Mode == SwapModeExactOut {
		maxInput = params.Threshold
	}
	var err error
	if !params.SwapBaseForQuote {
		if accounts.input, err = openPayingAccount(params.Payer, params.Owner, quoteMint, quoteProgram, maxInput); err != nil {
			return accounts, err
		}
		accounts.output, err = openTokenAccount(params.Payer, params.Receiver, baseMint, baseProgram)
		return accounts, err
	}
	if accounts.input, err = openPayingAccount(params.Payer, params.Owner, baseMint, baseProgram, maxInput); err != nil {
		return accounts, err
	}
	// Only its owner can close an account, so SOL for someone else takes another.
	if quoteMint == solana.WrappedSol && params.Receiver != params.Owner {
		accounts.output, err = c.openSOLReceiver(ctx, params.Payer, params.Owner, params.Receiver, swapSOLSeed)
	} else {
		accounts.output, err = openTokenAccount(params.Payer, params.Receiver, quoteMint, quoteProgram)
	}
	return accounts, err
}

// hookTransfers returns the transfers of the base token in a swap.
func (p SwapParams) hookTransfers(accounts swapAccounts) []hookTransfer {
	vault := p.Pool.Data.BaseVault
	if p.SwapBaseForQuote {
		return []hookTransfer{{
			kind:        dynamicbondingcurve.AccountsType_TransferHookBase,
			source:      accounts.input.address,
			destination: vault,
			authority:   p.Owner,
			receiver:    PoolAuthority,
		}}
	}
	transfers := []hookTransfer{{
		kind:        dynamicbondingcurve.AccountsType_TransferHookBase,
		source:      vault,
		destination: accounts.output.address,
		authority:   PoolAuthority,
		receiver:    p.Receiver,
	}}
	feeInBase := CollectFeeMode(p.Config.Data.CollectFeeMode) == CollectFeeModeOutputToken
	if feeInBase && !p.ReferralTokenAccount.IsZero() {
		transfers = append(transfers, hookTransfer{
			kind:        dynamicbondingcurve.AccountsType_TransferHookBaseReferral,
			source:      vault,
			destination: p.ReferralTokenAccount,
			authority:   PoolAuthority,
		})
	}
	return transfers
}

// needsInstructionsSysvar tells if the program has to see the transaction of a
// swap: to limit the buys of a rate limiter to one, or to find the creation of
// the pool that lowers the fee of its first swap.
func (p SwapParams) needsInstructionsSysvar() bool {
	config := p.Config.Data
	rateLimited := BaseFeeMode(config.PoolFees.BaseFee.BaseFeeMode) == BaseFeeModeRateLimiter && !p.SwapBaseForQuote
	return rateLimited || config.EnableFirstSwapWithMinFee == 1 && p.Pool.Data.HasSwap == 0
}

func buildSwap(params SwapParams, accounts swapAccounts, hook hookAccounts) ([]solana.Instruction, error) {
	if params.Amount == 0 {
		return nil, fmt.Errorf("%w: swap amount is 0", ErrInvalidParameter)
	}
	eventAuthority, err := findEventAuthority(dynamicbondingcurve.ProgramID)
	if err != nil {
		return nil, err
	}
	pool, config := params.Pool.Data, params.Config.Data
	amounts := dynamicbondingcurve.SwapParameters2{
		Amount0:  params.Amount,
		Amount1:  params.Threshold,
		SwapMode: uint8(params.Mode),
	}
	var extra solana.AccountMetaSlice
	if params.needsInstructionsSysvar() {
		extra.Append(solana.Meta(solana.SysVarInstructionsPubkey))
	}

	var swap solana.Instruction
	if params.Pool.HasTransferHook {
		builder := dynamicbondingcurve.NewSwap2WithTransferHookInstructionBuilder().
			SetParams(amounts).
			SetTransferHookAccountsInfo(hook.info).
			SetPoolAuthorityAccount(PoolAuthority).
			SetConfigAccount(params.Config.Address).
			SetPoolAccount(params.Pool.Address).
			SetInputTokenAccountAccount(accounts.input.address).
			SetOutputTokenAccountAccount(accounts.output.address).
			SetBaseVaultAccount(pool.BaseVault).
			SetQuoteVaultAccount(pool.QuoteVault).
			SetBaseMintAccount(pool.BaseMint).
			SetQuoteMintAccount(config.QuoteMint).
			SetPayerAccount(params.Owner).
			SetTokenBaseProgramAccount(baseTokenProgram(config)).
			SetTokenQuoteProgramAccount(quoteTokenProgram(config)).
			SetEventAuthorityAccount(eventAuthority).
			SetProgramAccount(dynamicbondingcurve.ProgramID)
		if !params.ReferralTokenAccount.IsZero() {
			builder.SetReferralTokenAccountAccount(params.ReferralTokenAccount)
		}
		builder.AccountMetaSlice = slices.Concat(builder.AccountMetaSlice, extra, hook.metas)
		swap, err = builder.ValidateAndBuild()
	} else {
		builder := dynamicbondingcurve.NewSwap2InstructionBuilder().
			SetParams(amounts).
			SetPoolAuthorityAccount(PoolAuthority).
			SetConfigAccount(params.Config.Address).
			SetPoolAccount(params.Pool.Address).
			SetInputTokenAccountAccount(accounts.input.address).
			SetOutputTokenAccountAccount(accounts.output.address).
			SetBaseVaultAccount(pool.BaseVault).
			SetQuoteVaultAccount(pool.QuoteVault).
			SetBaseMintAccount(pool.BaseMint).
			SetQuoteMintAccount(config.QuoteMint).
			SetPayerAccount(params.Owner).
			SetTokenBaseProgramAccount(baseTokenProgram(config)).
			SetTokenQuoteProgramAccount(quoteTokenProgram(config)).
			SetEventAuthorityAccount(eventAuthority).
			SetProgramAccount(dynamicbondingcurve.ProgramID)
		if !params.ReferralTokenAccount.IsZero() {
			builder.SetReferralTokenAccountAccount(params.ReferralTokenAccount)
		}
		builder.AccountMetaSlice = append(builder.AccountMetaSlice, extra...)
		swap, err = builder.ValidateAndBuild()
	}
	if err != nil {
		return nil, err
	}
	return slices.Concat(accounts.input.open, accounts.output.open, []solana.Instruction{swap}, accounts.input.close, accounts.output.close), nil
}
