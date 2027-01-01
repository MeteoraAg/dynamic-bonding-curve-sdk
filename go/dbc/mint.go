package dbc

import (
	"context"
	"fmt"

	"github.com/gagliardetto/solana-go"
	token2022 "github.com/gagliardetto/solana-go/programs/token-2022"
	"github.com/gagliardetto/solana-go/rpc"

	"github.com/MeteoraAg/dynamic-bonding-curve-sdk/go/dynamicbondingcurve"
)

// FetchMint reads a mint of either token program. Only a Token-2022 mint can
// have extensions.
func (c *Client) FetchMint(ctx context.Context, address solana.PublicKey) (*token2022.MintWithExtensions, error) {
	return fetchOne(ctx, c, address, decodeMint)
}

func decodeMint(address solana.PublicKey, account *rpc.Account) (*token2022.MintWithExtensions, error) {
	if isEmpty(account) {
		return nil, fmt.Errorf("%w: mint %s", ErrAccountNotFound, address)
	}
	if account.Owner != solana.TokenProgramID && account.Owner != solana.Token2022ProgramID {
		return nil, fmt.Errorf("%w: %s is not a mint", ErrInvalidParameter, address)
	}
	mint, err := token2022.DecodeMintWithExtensions(account.Data.GetBinary())
	if err != nil {
		return nil, fmt.Errorf("decode mint %s: %w", address, err)
	}
	return mint, nil
}

// FetchQuoteTransferFee reads the Token-2022 transfer fee of a config's quote
// token in the current epoch. It is nil for an SPL Token mint, for which it makes
// no request.
func (c *Client) FetchQuoteTransferFee(ctx context.Context, config dynamicbondingcurve.PoolConfigState) (*token2022.TransferFee, error) {
	if TokenType(config.QuoteTokenFlag) == TokenTypeSPL {
		return nil, nil
	}
	accounts, err := c.fetchRaw(ctx, config.QuoteMint, solana.SysVarClockPubkey)
	if err != nil {
		return nil, err
	}
	mint, err := decodeMint(config.QuoteMint, accounts[0])
	if err != nil {
		return nil, err
	}
	if mint.TransferFeeConfig == nil {
		return &token2022.TransferFee{}, nil
	}
	clock, err := decodeClock(accounts[1])
	if err != nil {
		return nil, err
	}
	fee := mint.TransferFeeConfig.GetEpochFee(clock.Epoch)
	return &fee, nil
}
