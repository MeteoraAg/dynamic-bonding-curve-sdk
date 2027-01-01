package dbc

import (
	"context"
	"fmt"

	"github.com/gagliardetto/solana-go"
	associatedtokenaccount "github.com/gagliardetto/solana-go/programs/associated-token-account"
	"github.com/gagliardetto/solana-go/programs/system"
	"github.com/gagliardetto/solana-go/programs/token"

	"github.com/MeteoraAg/dynamic-bonding-curve-sdk/go/dynamicbondingcurve"
)

// tokenAccountSize is how large an SPL Token account is.
const tokenAccountSize = 165

// Seeds of the temporary accounts that carry SOL to a receiver.
const (
	claimSOLSeed = "dbc-claim-wsol"
	swapSOLSeed  = "dbc-swap-wsol"
)

// tokenAccount is a token account for one instruction. open has to run before it
// and close after.
type tokenAccount struct {
	address     solana.PublicKey
	open, close []solana.Instruction
}

func tokenProgram(tokenType TokenType) solana.PublicKey {
	if tokenType == TokenTypeSPL {
		return solana.TokenProgramID
	}
	return solana.Token2022ProgramID
}

func baseTokenProgram(config dynamicbondingcurve.PoolConfigState) solana.PublicKey {
	return tokenProgram(TokenType(config.TokenType))
}

func quoteTokenProgram(config dynamicbondingcurve.PoolConfigState) solana.PublicKey {
	return tokenProgram(TokenType(config.QuoteTokenFlag))
}

// openTokenAccount returns owner's associated token account, which is created
// when missing. For SOL, that of a signing owner is closed at the end.
func openTokenAccount(payer, owner, mint, program solana.PublicKey) (tokenAccount, error) {
	address, _, err := solana.FindAssociatedTokenAddressWithProgram(owner, mint, program)
	if err != nil {
		return tokenAccount{}, err
	}
	create, err := associatedtokenaccount.NewCreateIdempotentInstructionWithTokenProgram(payer, owner, mint, program).ValidateAndBuild()
	if err != nil {
		return tokenAccount{}, err
	}
	account := tokenAccount{address: address, open: []solana.Instruction{create}}
	if mint == solana.WrappedSol {
		account.close = []solana.Instruction{closeTokenAccount(address, owner, owner)}
	}
	return account, nil
}

// openPayingAccount returns owner's associated token account with amount to pay
// out of it. SOL is wrapped for it.
func openPayingAccount(payer, owner, mint, program solana.PublicKey, amount uint64) (tokenAccount, error) {
	if mint != solana.WrappedSol {
		address, _, err := solana.FindAssociatedTokenAddressWithProgram(owner, mint, program)
		return tokenAccount{address: address}, err
	}
	account, err := openTokenAccount(payer, owner, mint, program)
	if err != nil {
		return tokenAccount{}, err
	}
	account.open = append(account.open,
		system.NewTransferInstruction(amount, owner, account.address).Build(),
		token.NewSyncNativeInstruction(account.address).Build(),
	)
	return account, nil
}

// openSOLReceiver returns a temporary wrapped SOL account of owner, which signs.
// Closing it sends what it received to receiver as SOL.
func (c *Client) openSOLReceiver(ctx context.Context, payer, owner, receiver solana.PublicKey, seed string) (tokenAccount, error) {
	address, err := solana.CreateWithSeed(owner, seed, solana.TokenProgramID)
	if err != nil {
		return tokenAccount{}, err
	}
	rent, err := c.rpc.GetMinimumBalanceForRentExemption(ctx, tokenAccountSize, c.commitment)
	if err != nil {
		return tokenAccount{}, fmt.Errorf("fetch rent: %w", err)
	}
	return tokenAccount{
		address: address,
		open: []solana.Instruction{
			system.NewTransferInstruction(rent, payer, address).Build(),
			system.NewAllocateWithSeedInstruction(owner, seed, tokenAccountSize, solana.TokenProgramID, address, owner).Build(),
			token.NewInitializeAccount3Instruction(owner, address, solana.WrappedSol).Build(),
		},
		close: []solana.Instruction{closeTokenAccount(address, receiver, owner)},
	}, nil
}

func closeTokenAccount(account, destination, owner solana.PublicKey) solana.Instruction {
	return token.NewCloseAccountInstruction(account, destination, owner, nil).Build()
}

// signers checks the signer of an operation and defaults its payer to it.
func signers(owner, payer solana.PublicKey) (solana.PublicKey, solana.PublicKey, error) {
	if owner.IsZero() {
		return owner, payer, fmt.Errorf("%w: signer is not set", ErrInvalidParameter)
	}
	return owner, orDefault(payer, owner), nil
}

func orDefault(key, fallback solana.PublicKey) solana.PublicKey {
	if key.IsZero() {
		return fallback
	}
	return key
}
