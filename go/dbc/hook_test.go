package dbc_test

import (
	"encoding/binary"
	"slices"
	"strings"
	"testing"

	"github.com/gagliardetto/solana-go"

	"github.com/MeteoraAg/dynamic-bonding-curve-sdk/go/dbc"
	"github.com/MeteoraAg/dynamic-bonding-curve-sdk/go/dynamicbondingcurve"
)

// extraMeta is an entry of a transfer hook's ExtraAccountMetaList.
type extraMeta struct {
	kind     byte
	config   []byte
	signer   byte
	writable byte
}

func encodeExtraMetas(metas []extraMeta) []byte {
	data := make([]byte, 12, 16+35*len(metas))
	data = binary.LittleEndian.AppendUint32(data, uint32(len(metas)))
	for _, meta := range metas {
		var config [32]byte
		copy(config[:], meta.config)
		data = append(data, meta.kind)
		data = append(data, config[:]...)
		data = append(data, meta.signer, meta.writable)
	}
	return data
}

// hookMint returns a Token-2022 mint with a transfer hook. A zero hook is one
// that was taken off.
func hookMint(hook solana.PublicKey) []byte {
	const (
		decimalsOffset, initializedOffset = 44, 45
		accountTypeOffset                 = 165
		transferHookExtension, size       = 14, 64
	)
	data := make([]byte, accountTypeOffset, accountTypeOffset+5+size)
	data[decimalsOffset], data[initializedOffset] = 6, 1
	data = append(data, 1) // a mint
	data = binary.LittleEndian.AppendUint16(data, transferHookExtension)
	data = binary.LittleEndian.AppendUint16(data, size)
	data = append(data, make([]byte, 32)...)
	return append(data, hook[:]...)
}

// The seeds and sources of an entry's address.
func literalSeed(s string) []byte                 { return append([]byte{1, byte(len(s))}, s...) }
func dataSeed(offset, length byte) []byte         { return []byte{2, offset, length} }
func keySeed(index byte) []byte                   { return []byte{3, index} }
func accountSeed(index, offset, size byte) []byte { return []byte{4, index, offset, size} }

func TestTransferHookAccounts(t *testing.T) {
	const hookPDA, addressInData, externalPDA = 1, 2, 128
	hook, mint, owner := key(50), key(51), key(52)
	other, otherProgram := key(53), key(54)
	pda := func(program solana.PublicKey, seeds ...[]byte) solana.PublicKey {
		address, _, err := solana.FindProgramAddress(seeds, program)
		if err != nil {
			t.Fatal(err)
		}
		return address
	}
	list := extraMetasAddress(t, hook, mint)
	wallet := pda(solana.SPLAssociatedTokenAccountProgramID, owner[:], solana.Token2022ProgramID[:], mint[:])
	execute := []byte{105, 37, 101, 197, 75, 251, 102, 26}

	// The accounts before the extra ones: 0 source, 1 mint, 2 destination, 3
	// authority, 4 the list.
	tests := []struct {
		name string
		sell bool
		// exists says that the user has its account of the token.
		exists bool
		metas  []extraMeta
		want   []*solana.AccountMeta
	}{
		{"no entries", false, false, nil, nil},
		{"literal addresses", false, false,
			[]extraMeta{{config: other[:], writable: 1}, {config: otherProgram[:]}},
			[]*solana.AccountMeta{solana.Meta(other).WRITE(), solana.Meta(otherProgram)}},
		{"PDA of the hook", false, false,
			[]extraMeta{{kind: hookPDA, config: slices.Concat(literalSeed("counter"), keySeed(1)), writable: 1}},
			[]*solana.AccountMeta{solana.Meta(pda(hook, []byte("counter"), mint[:])).WRITE()}},
		{"PDA from the instruction", false, false,
			[]extraMeta{{kind: hookPDA, config: dataSeed(0, 8)}},
			[]*solana.AccountMeta{solana.Meta(pda(hook, execute))}},
		{"PDA of another program, from an entry before it", false, false,
			[]extraMeta{{config: otherProgram[:]}, {kind: externalPDA + 5, config: keySeed(5)}},
			[]*solana.AccountMeta{solana.Meta(otherProgram), solana.Meta(pda(otherProgram, otherProgram[:]))}},
		{"owner of the source", true, true,
			[]extraMeta{{kind: hookPDA, config: accountSeed(0, 32, 32)}},
			[]*solana.AccountMeta{solana.Meta(pda(hook, owner[:]))}},
		{"owner of a source that does not exist", true, false,
			[]extraMeta{{kind: hookPDA, config: accountSeed(0, 32, 32)}},
			[]*solana.AccountMeta{solana.Meta(pda(hook, owner[:]))}},
		{"owner of a vault that does not exist", true, false,
			[]extraMeta{{kind: hookPDA, config: accountSeed(2, 32, 32)}},
			[]*solana.AccountMeta{solana.Meta(pda(hook, dbc.PoolAuthority[:]))}},
		// The swap creates the account that receives the tokens.
		{"owner of a destination that does not exist", false, false,
			[]extraMeta{{kind: hookPDA, config: accountSeed(2, 32, 32)}},
			[]*solana.AccountMeta{solana.Meta(pda(hook, owner[:]))}},
		{"address in an account", true, true,
			[]extraMeta{{kind: addressInData, config: []byte{2, 0, 32}}},
			[]*solana.AccountMeta{solana.Meta(owner)}},
		// An account keeps the rights that it has in the transfer.
		{"mint as writable and signer", false, false,
			[]extraMeta{{config: mint[:], signer: 1, writable: 1}},
			[]*solana.AccountMeta{solana.Meta(mint)}},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			fake := &fakeRPC{}
			fake.set(mint, solana.Token2022ProgramID, hookMint(hook))
			fake.set(list, hook, encodeExtraMetas(test.metas))
			if test.exists {
				fake.set(wallet, solana.Token2022ProgramID, slices.Concat(mint[:], owner[:], make([]byte, 101)))
			}
			got, err := hookSwapAccounts(t, fake, test.sell)
			if err != nil {
				t.Fatal(err)
			}
			want := append(test.want, solana.Meta(hook), solana.Meta(list))
			if !slices.EqualFunc(got, want, func(a, b *solana.AccountMeta) bool { return *a == *b }) {
				t.Errorf("accounts = %v, want %v", got, want)
			}
		})
	}
}

// extraMetasAddress returns the address of a hook's extra accounts for a mint.
func extraMetasAddress(t *testing.T, hook, mint solana.PublicKey) solana.PublicKey {
	t.Helper()
	address, _, err := solana.FindProgramAddress([][]byte{[]byte("extra-account-metas"), mint[:]}, hook)
	if err != nil {
		t.Fatal(err)
	}
	return address
}

// hookSwapAccounts returns what a swap by key 52 passes on to hook 50 of mint 51.
func hookSwapAccounts(t *testing.T, fake *fakeRPC, sell bool) ([]*solana.AccountMeta, error) {
	t.Helper()
	config := key(60)
	instructions, err := dbc.NewClient(fake).Swap(t.Context(), dbc.SwapParams{
		Pool: dbc.Pool{
			Address:         key(61),
			Data:            dynamicbondingcurve.PoolState{Config: config, BaseMint: key(51), BaseVault: key(62), QuoteVault: key(63)},
			HasTransferHook: true,
		},
		Config: dbc.Config{
			Address:             config,
			Data:                dynamicbondingcurve.PoolConfigState{QuoteMint: key(64), TokenType: uint8(dbc.TokenTypeToken2022)},
			TransferHookProgram: key(50),
		},
		Owner:            key(52),
		SwapBaseForQuote: sell,
		Amount:           1,
	})
	if err != nil {
		return nil, err
	}
	const ownAccounts = 15
	return instructions[len(instructions)-1].Accounts()[ownAccounts:], nil
}

// A complete curve takes the hook off the mint.
func TestTransferHookTakenOff(t *testing.T) {
	fake := &fakeRPC{}
	fake.set(key(51), solana.Token2022ProgramID, hookMint(solana.PublicKey{}))
	accounts, err := hookSwapAccounts(t, fake, false)
	if err != nil {
		t.Fatal(err)
	}
	if len(accounts) != 0 {
		t.Errorf("accounts = %v, want none", accounts)
	}
}

func TestTransferHookRefused(t *testing.T) {
	const hookPDA = 1
	for _, test := range []struct {
		name string
		list []byte
		want string
	}{
		{"address from the amount", encodeExtraMetas([]extraMeta{{kind: hookPDA, config: dataSeed(8, 8)}}), "depends on the transferred amount"},
		{"address from a later entry", encodeExtraMetas([]extraMeta{{kind: hookPDA, config: keySeed(5)}}), "no account 5 before it"},
		{"unknown seed", encodeExtraMetas([]extraMeta{{kind: hookPDA, config: []byte{9}}}), "unknown kind of seed 9"},
		{"unknown entry", encodeExtraMetas([]extraMeta{{kind: 3}}), "unknown kind of account 3"},
		{"short list", encodeExtraMetas([]extraMeta{{}})[:40], "too short"},
	} {
		t.Run(test.name, func(t *testing.T) {
			fake := &fakeRPC{}
			fake.set(key(51), solana.Token2022ProgramID, hookMint(key(50)))
			fake.set(extraMetasAddress(t, key(50), key(51)), key(50), test.list)
			if _, err := hookSwapAccounts(t, fake, false); err == nil || !strings.Contains(err.Error(), test.want) {
				t.Errorf("error = %v, want one with %q", err, test.want)
			}
		})
	}
}
