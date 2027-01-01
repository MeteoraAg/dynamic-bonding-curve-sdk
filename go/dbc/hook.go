package dbc

import (
	"context"
	"encoding/binary"
	"errors"
	"fmt"

	"github.com/gagliardetto/solana-go"

	"github.com/MeteoraAg/dynamic-bonding-curve-sdk/go/dynamicbondingcurve"
)

// hookTransfer is a transfer of a base token that has a transfer hook.
type hookTransfer struct {
	kind                           dynamicbondingcurve.AccountsType
	source, destination, authority solana.PublicKey
	// receiver owns the destination, which may not exist yet. It is zero for a
	// destination that has to.
	receiver solana.PublicKey
}

// hookAccounts are the extra accounts that an instruction passes on to the
// transfer hook of its transfers.
type hookAccounts struct {
	info  dynamicbondingcurve.TransferHookAccountsInfo
	metas solana.AccountMetaSlice
}

func (a *hookAccounts) add(kind dynamicbondingcurve.AccountsType, metas []*solana.AccountMeta) {
	a.info.Slices = append(a.info.Slices, dynamicbondingcurve.RemainingAccountsSlice{
		AccountsType: kind,
		Length:       uint8(len(metas)),
	})
	a.metas = append(a.metas, metas...)
}

// resolveHook returns the accounts that a config's transfer hook needs for
// transfers of a base token. There are none once the curve is complete, because
// the mint has no hook any more.
func (c *Client) resolveHook(ctx context.Context, config Config, baseMint solana.PublicKey, transfers ...hookTransfer) (hookAccounts, error) {
	program := config.TransferHookProgram
	list, err := findAddress(program, []byte("extra-account-metas"), baseMint[:])
	if err != nil {
		return hookAccounts{}, err
	}
	raw, err := c.fetchRaw(ctx, baseMint, list)
	if err != nil {
		return hookAccounts{}, err
	}
	mint, err := decodeMint(baseMint, raw[0])
	if err != nil {
		return hookAccounts{}, err
	}
	var accounts hookAccounts
	if mint.TransferHook == nil || mint.TransferHook.ProgramID.IsNone() {
		return accounts, nil
	}
	if isEmpty(raw[1]) {
		for _, transfer := range transfers {
			accounts.add(transfer.kind, []*solana.AccountMeta{solana.Meta(program)})
		}
		return accounts, nil
	}
	entries, err := decodeExtraMetas(raw[1].Data.GetBinary())
	if err != nil {
		return hookAccounts{}, fmt.Errorf("extra accounts of transfer hook %s: %w", program, err)
	}
	data := map[solana.PublicKey][]byte{baseMint: raw[0].Data.GetBinary(), list: raw[1].Data.GetBinary()}
	for _, transfer := range transfers {
		resolver := hookResolver{client: c, program: program, transfer: transfer, mint: baseMint, data: data}
		for _, key := range []solana.PublicKey{transfer.source, baseMint, transfer.destination, transfer.authority, list} {
			resolver.metas = append(resolver.metas, solana.Meta(key))
		}
		base := len(resolver.metas)
		for _, entry := range entries {
			if err := resolver.resolve(ctx, entry); err != nil {
				return hookAccounts{}, fmt.Errorf("extra accounts of transfer hook %s: %w", program, err)
			}
		}
		accounts.add(transfer.kind, append(resolver.metas[base:], solana.Meta(program), solana.Meta(list)))
	}
	return accounts, nil
}

var errShortHookData = errors.New("data is too short")

// extraMeta is an entry of a hook's ExtraAccountMetaList.
type extraMeta struct {
	kind               uint8
	address            [32]byte
	isSigner, writable bool
}

const (
	extraMetaSize = 1 + 32 + 1 + 1

	// Kinds of extraMeta. One over externalPDA is a PDA of the program at that
	// index of the accounts.
	literalAddress = 0
	hookPDA        = 1
	addressInData  = 2
	externalPDA    = 128

	// Kinds of seeds in the address of a PDA.
	seedEnd             = 0
	seedLiteral         = 1
	seedInstructionData = 2
	seedAccountKey      = 3
	seedAccountData     = 4

	// Sources of addressInData.
	addressInInstruction = 1
	addressInAccount     = 2
)

// seedArgs is how many arguments each kind of seed has.
var seedArgs = map[uint8]int{seedLiteral: 1, seedInstructionData: 2, seedAccountKey: 1, seedAccountData: 3}

func decodeExtraMetas(data []byte) ([]extraMeta, error) {
	// The discriminator of the hook instruction and the length of the list.
	const headerSize = 8 + 4
	if len(data) < headerSize+4 {
		return nil, errShortHookData
	}
	count := uint64(binary.LittleEndian.Uint32(data[headerSize:]))
	data = data[headerSize+4:]
	if uint64(len(data)) < count*extraMetaSize {
		return nil, errShortHookData
	}
	metas := make([]extraMeta, count)
	for i := range metas {
		entry := data[i*extraMetaSize:]
		metas[i] = extraMeta{kind: entry[0], address: [32]byte(entry[1:33]), isSigner: entry[33] != 0, writable: entry[34] != 0}
	}
	return metas, nil
}

// hookResolver works out the addresses of a hook's extra accounts for one
// transfer. They can depend on the accounts before them.
type hookResolver struct {
	client   *Client
	program  solana.PublicKey
	transfer hookTransfer
	mint     solana.PublicKey
	// metas are the accounts of the hook instruction.
	metas []*solana.AccountMeta
	// data is the content of accounts that were read already.
	data map[solana.PublicKey][]byte
}

func (r *hookResolver) resolve(ctx context.Context, entry extraMeta) error {
	address, err := r.address(ctx, entry)
	if err != nil {
		return err
	}
	meta := solana.NewAccountMeta(address, entry.writable, entry.isSigner)
	// The hook cannot get more rights on an account than it already has.
	for _, other := range r.metas {
		if other.PublicKey == address {
			meta.IsSigner = meta.IsSigner && other.IsSigner
			meta.IsWritable = meta.IsWritable && other.IsWritable
		}
	}
	r.metas = append(r.metas, meta)
	return nil
}

func (r *hookResolver) address(ctx context.Context, entry extraMeta) (solana.PublicKey, error) {
	switch {
	case entry.kind == literalAddress:
		return entry.address, nil
	case entry.kind == addressInData:
		var key []byte
		var err error
		switch config := entry.address; config[0] {
		case addressInInstruction:
			key, err = instructionData(config[1], 32)
		case addressInAccount:
			key, err = r.accountData(ctx, config[1], config[2], 32)
		default:
			err = fmt.Errorf("unknown address source %d", config[0])
		}
		if err != nil {
			return solana.PublicKey{}, err
		}
		return solana.PublicKeyFromBytes(key), nil
	case entry.kind == hookPDA || entry.kind >= externalPDA:
		program := r.program
		if entry.kind >= externalPDA {
			key, err := r.key(entry.kind - externalPDA)
			if err != nil {
				return solana.PublicKey{}, err
			}
			program = key
		}
		seeds, err := r.seeds(ctx, entry.address[:])
		if err != nil {
			return solana.PublicKey{}, err
		}
		return findAddress(program, seeds...)
	}
	return solana.PublicKey{}, fmt.Errorf("unknown kind of account %d", entry.kind)
}

func (r *hookResolver) seeds(ctx context.Context, config []byte) ([][]byte, error) {
	var seeds [][]byte
	for len(config) > 0 && config[0] != seedEnd {
		kind, args := config[0], config[1:]
		size, ok := seedArgs[kind]
		if !ok {
			return nil, fmt.Errorf("unknown kind of seed %d", kind)
		}
		if len(args) < size {
			return nil, errShortHookData
		}
		config = args[size:]
		var seed []byte
		var err error
		switch kind {
		case seedLiteral:
			if seed, err = slice(config, 0, args[0]); err == nil {
				config = config[args[0]:]
			}
		case seedInstructionData:
			seed, err = instructionData(args[0], args[1])
		case seedAccountKey:
			var key solana.PublicKey
			key, err = r.key(args[0])
			seed = key[:]
		case seedAccountData:
			seed, err = r.accountData(ctx, args[0], args[1], args[2])
		}
		if err != nil {
			return nil, err
		}
		seeds = append(seeds, seed)
	}
	return seeds, nil
}

func (r *hookResolver) key(index uint8) (solana.PublicKey, error) {
	if int(index) >= len(r.metas) {
		return solana.PublicKey{}, fmt.Errorf("there is no account %d before it", index)
	}
	return r.metas[index].PublicKey, nil
}

func (r *hookResolver) accountData(ctx context.Context, index, offset, length uint8) ([]byte, error) {
	key, err := r.key(index)
	if err != nil {
		return nil, err
	}
	data, ok := r.data[key]
	if !ok {
		accounts, err := r.client.fetchRaw(ctx, key)
		if err != nil {
			return nil, err
		}
		switch {
		case !isEmpty(accounts[0]):
			data = accounts[0].Data.GetBinary()
		case key == r.transfer.source:
			data = newTokenAccountData(r.mint, r.transfer.authority)
		case key == r.transfer.destination && !r.transfer.receiver.IsZero():
			data = newTokenAccountData(r.mint, r.transfer.receiver)
		default:
			return nil, fmt.Errorf("%w: %s", ErrAccountNotFound, key)
		}
		r.data[key] = data
	}
	return slice(data, offset, length)
}

// newTokenAccountData returns the content of a token account that the
// instructions before the transfer create.
func newTokenAccountData(mint, owner solana.PublicKey) []byte {
	const ownerOffset, stateOffset = 32, 108
	data := make([]byte, tokenAccountSize)
	copy(data, mint[:])
	copy(data[ownerOffset:], owner[:])
	data[stateOffset] = 1
	return data
}

// instructionData reads the data of the hook instruction. All that is known of
// it is its discriminator, because the amount depends on the swap.
func instructionData(offset, length uint8) ([]byte, error) {
	discriminator := []byte{105, 37, 101, 197, 75, 251, 102, 26}
	data, err := slice(discriminator, offset, length)
	if err != nil {
		return nil, errors.New("an address depends on the transferred amount")
	}
	return data, nil
}

func slice(data []byte, offset, length uint8) ([]byte, error) {
	end := int(offset) + int(length)
	if end > len(data) {
		return nil, errShortHookData
	}
	return data[offset:end], nil
}
