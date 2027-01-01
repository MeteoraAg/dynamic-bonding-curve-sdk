package dbc

import (
	"context"
	"fmt"

	"github.com/gagliardetto/solana-go"

	"github.com/MeteoraAg/dynamic-bonding-curve-sdk/go/dynamicbondingcurve"
)

// CreatePoolParams are the parameters of [Client.CreatePool].
type CreatePoolParams struct {
	// Config comes from [Client.FetchConfig], or from [Client.CreateConfig] when
	// it is not on chain yet.
	Config Config
	// BaseMint is the address of a new keypair, which signs. It becomes the mint
	// of the launched token.
	BaseMint solana.PublicKey
	// Creator signs, and owns the pool.
	Creator solana.PublicKey
	// Payer signs, and pays for the accounts and the pool creation fee. It
	// defaults to Creator.
	Payer             solana.PublicKey
	Name, Symbol, URI string
	// FirstBuys are buys right after the creation, in the same transaction.
	FirstBuys []FirstBuy
}

// FirstBuy is a buy in the transaction that creates a pool.
type FirstBuy struct {
	// Buyer signs, and pays.
	Buyer solana.PublicKey
	// Receiver gets the base tokens. It defaults to Buyer.
	Receiver solana.PublicKey
	// Amount is what Buyer pays. Quote it with [PreviewPool].
	Amount           uint64
	MinimumAmountOut uint64
	// ReferralTokenAccount receives the referral share of the fee. Optional. A
	// buy with a referral does not get the lower fee that some configs have for
	// the first swap.
	ReferralTokenAccount solana.PublicKey
	// TransferHookAccounts are the extra accounts of the token's transfer hook,
	// which cannot be looked up before the token exists. They default to the hook
	// program.
	TransferHookAccounts []*solana.AccountMeta
}

// NewPool is a pool to be created by Instructions.
type NewPool struct {
	Pool solana.PublicKey
	// Instructions start with the one that creates the pool and the token.
	Instructions []solana.Instruction
}

// CreatePool builds the launch of a token from a config.
func (c *Client) CreatePool(ctx context.Context, params CreatePoolParams) (NewPool, error) {
	creator, payer, err := signers(params.Creator, params.Payer)
	if err != nil {
		return NewPool{}, err
	}
	params.Creator, params.Payer = creator, payer
	if params.BaseMint.IsZero() {
		return NewPool{}, fmt.Errorf("%w: base mint is not set", ErrInvalidParameter)
	}
	pool, err := newPool(params)
	if err != nil {
		return NewPool{}, err
	}
	var badge solana.AccountMetaSlice
	if TokenType(params.Config.Data.QuoteTokenFlag) == TokenTypeToken2022 {
		quote, err := c.fetchQuoteMint(ctx, params.Config.Data.QuoteMint)
		if err != nil {
			return NewPool{}, err
		}
		badge = quote.badgeAccounts()
	}
	create, err := createPoolInstruction(params, pool, badge)
	if err != nil {
		return NewPool{}, err
	}
	instructions := []solana.Instruction{create}
	for i, buy := range params.FirstBuys {
		swap, err := c.firstBuy(ctx, params.Config, pool, buy)
		if err != nil {
			return NewPool{}, fmt.Errorf("first buy %d: %w", i, err)
		}
		instructions = append(instructions, swap...)
	}
	return NewPool{Pool: pool.Address, Instructions: instructions}, nil
}

// newPool returns the accounts of a pool that does not exist yet.
func newPool(params CreatePoolParams) (Pool, error) {
	config, quoteMint := params.Config, params.Config.Data.QuoteMint
	address, err := FindPoolAddress(config.Address, params.BaseMint, quoteMint)
	if err != nil {
		return Pool{}, err
	}
	baseVault, err := FindTokenVaultAddress(address, params.BaseMint)
	if err != nil {
		return Pool{}, err
	}
	quoteVault, err := FindTokenVaultAddress(address, quoteMint)
	if err != nil {
		return Pool{}, err
	}
	return Pool{
		Address: address,
		Data: dynamicbondingcurve.PoolState{
			Config:     config.Address,
			Creator:    params.Creator,
			BaseMint:   params.BaseMint,
			BaseVault:  baseVault,
			QuoteVault: quoteVault,
		},
		HasTransferHook: !config.TransferHookProgram.IsZero(),
	}, nil
}

func createPoolInstruction(params CreatePoolParams, pool Pool, badge solana.AccountMetaSlice) (solana.Instruction, error) {
	eventAuthority, err := findEventAuthority(dynamicbondingcurve.ProgramID)
	if err != nil {
		return nil, err
	}
	config := params.Config.Data
	metadata := dynamicbondingcurve.InitializePoolParameters{Name: params.Name, Symbol: params.Symbol, Uri: params.URI}
	if TokenType(config.TokenType) == TokenTypeSPL {
		mintMetadata, err := findMintMetadata(params.BaseMint)
		if err != nil {
			return nil, err
		}
		builder := dynamicbondingcurve.NewInitializeVirtualPoolWithSplTokenInstructionBuilder().
			SetParams(metadata).
			SetConfigAccount(params.Config.Address).
			SetPoolAuthorityAccount(PoolAuthority).
			SetCreatorAccount(params.Creator).
			SetBaseMintAccount(params.BaseMint).
			SetQuoteMintAccount(config.QuoteMint).
			SetPoolAccount(pool.Address).
			SetBaseVaultAccount(pool.Data.BaseVault).
			SetQuoteVaultAccount(pool.Data.QuoteVault).
			SetMintMetadataAccount(mintMetadata).
			SetMetadataProgramAccount(metaplexProgramID).
			SetPayerAccount(params.Payer).
			SetTokenQuoteProgramAccount(quoteTokenProgram(config)).
			SetTokenProgramAccount(solana.TokenProgramID).
			SetSystemProgramAccount(solana.SystemProgramID).
			SetEventAuthorityAccount(eventAuthority).
			SetProgramAccount(dynamicbondingcurve.ProgramID)
		builder.AccountMetaSlice = append(builder.AccountMetaSlice, badge...)
		return builder.ValidateAndBuild()
	}
	if pool.HasTransferHook {
		builder := dynamicbondingcurve.NewInitializeVirtualPoolWithToken2022TransferHookInstructionBuilder().
			SetParams(metadata).
			SetConfigAccount(params.Config.Address).
			SetPoolAuthorityAccount(PoolAuthority).
			SetCreatorAccount(params.Creator).
			SetBaseMintAccount(params.BaseMint).
			SetQuoteMintAccount(config.QuoteMint).
			SetPoolAccount(pool.Address).
			SetBaseVaultAccount(pool.Data.BaseVault).
			SetQuoteVaultAccount(pool.Data.QuoteVault).
			SetTransferHookProgramAccount(params.Config.TransferHookProgram).
			SetPayerAccount(params.Payer).
			SetTokenQuoteProgramAccount(quoteTokenProgram(config)).
			SetTokenProgramAccount(solana.Token2022ProgramID).
			SetSystemProgramAccount(solana.SystemProgramID).
			SetEventAuthorityAccount(eventAuthority).
			SetProgramAccount(dynamicbondingcurve.ProgramID)
		builder.AccountMetaSlice = append(builder.AccountMetaSlice, badge...)
		return builder.ValidateAndBuild()
	}
	builder := dynamicbondingcurve.NewInitializeVirtualPoolWithToken2022InstructionBuilder().
		SetParams(metadata).
		SetConfigAccount(params.Config.Address).
		SetPoolAuthorityAccount(PoolAuthority).
		SetCreatorAccount(params.Creator).
		SetBaseMintAccount(params.BaseMint).
		SetQuoteMintAccount(config.QuoteMint).
		SetPoolAccount(pool.Address).
		SetBaseVaultAccount(pool.Data.BaseVault).
		SetQuoteVaultAccount(pool.Data.QuoteVault).
		SetPayerAccount(params.Payer).
		SetTokenQuoteProgramAccount(quoteTokenProgram(config)).
		SetTokenProgramAccount(solana.Token2022ProgramID).
		SetSystemProgramAccount(solana.SystemProgramID).
		SetEventAuthorityAccount(eventAuthority).
		SetProgramAccount(dynamicbondingcurve.ProgramID)
	builder.AccountMetaSlice = append(builder.AccountMetaSlice, badge...)
	return builder.ValidateAndBuild()
}

func (c *Client) firstBuy(ctx context.Context, config Config, pool Pool, buy FirstBuy) ([]solana.Instruction, error) {
	if buy.Buyer.IsZero() {
		return nil, fmt.Errorf("%w: buyer is not set", ErrInvalidParameter)
	}
	params := SwapParams{
		Pool:                 pool,
		Config:               config,
		Owner:                buy.Buyer,
		Payer:                buy.Buyer,
		Receiver:             orDefault(buy.Receiver, buy.Buyer),
		Mode:                 SwapModeExactIn,
		Amount:               buy.Amount,
		Threshold:            buy.MinimumAmountOut,
		ReferralTokenAccount: buy.ReferralTokenAccount,
	}
	accounts, err := c.openSwapAccounts(ctx, params)
	if err != nil {
		return nil, err
	}
	var hook hookAccounts
	if pool.HasTransferHook {
		metas := buy.TransferHookAccounts
		if len(metas) == 0 {
			metas = []*solana.AccountMeta{solana.Meta(config.TransferHookProgram)}
		}
		for _, transfer := range params.hookTransfers(accounts) {
			hook.add(transfer.kind, metas)
		}
	}
	return buildSwap(params, accounts, hook)
}
