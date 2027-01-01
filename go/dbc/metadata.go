package dbc

import (
	"github.com/gagliardetto/solana-go"

	"github.com/MeteoraAg/dynamic-bonding-curve-sdk/go/dynamicbondingcurve"
)

// Metadata is what a partner or a creator can store about itself or its pool.
type Metadata struct{ Name, Website, Logo string }

// CreatePartnerMetadataParams are the parameters of
// [Client.CreatePartnerMetadata].
type CreatePartnerMetadataParams struct {
	// FeeClaimer signs. Its metadata is for all configs it claims the fees of.
	FeeClaimer solana.PublicKey
	// Payer signs, and pays for the account. It defaults to FeeClaimer.
	Payer    solana.PublicKey
	Metadata Metadata
}

// CreatePartnerMetadata builds the creation of a partner's metadata.
func (c *Client) CreatePartnerMetadata(params CreatePartnerMetadataParams) ([]solana.Instruction, error) {
	feeClaimer, payer, err := signers(params.FeeClaimer, params.Payer)
	if err != nil {
		return nil, err
	}
	address, err := FindPartnerMetadataAddress(feeClaimer)
	if err != nil {
		return nil, err
	}
	eventAuthority, err := findEventAuthority(dynamicbondingcurve.ProgramID)
	if err != nil {
		return nil, err
	}
	create, err := dynamicbondingcurve.NewCreatePartnerMetadataInstructionBuilder().
		SetMetadata(dynamicbondingcurve.CreatePartnerMetadataParameters{
			Name:    params.Metadata.Name,
			Website: params.Metadata.Website,
			Logo:    params.Metadata.Logo,
		}).
		SetPartnerMetadataAccount(address).
		SetPayerAccount(payer).
		SetFeeClaimerAccount(feeClaimer).
		SetSystemProgramAccount(solana.SystemProgramID).
		SetEventAuthorityAccount(eventAuthority).
		SetProgramAccount(dynamicbondingcurve.ProgramID).
		ValidateAndBuild()
	if err != nil {
		return nil, err
	}
	return []solana.Instruction{create}, nil
}

// CreatePoolMetadataParams are the parameters of [Client.CreatePoolMetadata].
type CreatePoolMetadataParams struct {
	Pool solana.PublicKey
	// Creator signs. It is the creator of the pool.
	Creator solana.PublicKey
	// Payer signs, and pays for the account. It defaults to Creator.
	Payer    solana.PublicKey
	Metadata Metadata
}

// CreatePoolMetadata builds the creation of a pool's metadata.
func (c *Client) CreatePoolMetadata(params CreatePoolMetadataParams) ([]solana.Instruction, error) {
	creator, payer, err := signers(params.Creator, params.Payer)
	if err != nil {
		return nil, err
	}
	address, err := FindPoolMetadataAddress(params.Pool)
	if err != nil {
		return nil, err
	}
	eventAuthority, err := findEventAuthority(dynamicbondingcurve.ProgramID)
	if err != nil {
		return nil, err
	}
	create, err := dynamicbondingcurve.NewCreateVirtualPoolMetadataInstructionBuilder().
		SetMetadata(dynamicbondingcurve.CreateVirtualPoolMetadataParameters{
			Name:    params.Metadata.Name,
			Website: params.Metadata.Website,
			Logo:    params.Metadata.Logo,
		}).
		SetVirtualPoolAccount(params.Pool).
		SetVirtualPoolMetadataAccount(address).
		SetCreatorAccount(creator).
		SetPayerAccount(payer).
		SetSystemProgramAccount(solana.SystemProgramID).
		SetEventAuthorityAccount(eventAuthority).
		SetProgramAccount(dynamicbondingcurve.ProgramID).
		ValidateAndBuild()
	if err != nil {
		return nil, err
	}
	return []solana.Instruction{create}, nil
}
