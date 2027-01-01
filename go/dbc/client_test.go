package dbc_test

import (
	"bytes"
	"context"
	"errors"
	"slices"
	"strings"
	"testing"

	bin "github.com/gagliardetto/binary"
	"github.com/gagliardetto/solana-go"
	"github.com/gagliardetto/solana-go/rpc"

	"github.com/MeteoraAg/dynamic-bonding-curve-sdk/go/dbc"
	"github.com/MeteoraAg/dynamic-bonding-curve-sdk/go/dynamicbondingcurve"
)

// fakeRPC serves accounts from memory and records what it was asked.
type fakeRPC struct {
	accounts    map[solana.PublicKey]*rpc.Account
	batches     []int
	commitments []rpc.CommitmentType
}

func (f *fakeRPC) GetMultipleAccountsWithOpts(_ context.Context, addresses []solana.PublicKey, opts *rpc.GetMultipleAccountsOpts) (*rpc.GetMultipleAccountsResult, error) {
	f.batches = append(f.batches, len(addresses))
	f.commitments = append(f.commitments, opts.Commitment)
	result := &rpc.GetMultipleAccountsResult{}
	for _, address := range addresses {
		result.Value = append(result.Value, f.accounts[address])
	}
	return result, nil
}

func (f *fakeRPC) GetProgramAccountsWithOpts(_ context.Context, _ solana.PublicKey, opts *rpc.GetProgramAccountsOpts) (rpc.GetProgramAccountsResult, error) {
	f.commitments = append(f.commitments, opts.Commitment)
	var result rpc.GetProgramAccountsResult
	for address, account := range f.accounts {
		data := account.Data.GetBinary()
		matches := !slices.ContainsFunc(opts.Filters, func(filter rpc.RPCFilter) bool {
			return !bytes.HasPrefix(data[filter.Memcmp.Offset:], filter.Memcmp.Bytes)
		})
		if matches {
			result = append(result, &rpc.KeyedAccount{Pubkey: address, Account: account})
		}
	}
	return result, nil
}

func (f *fakeRPC) GetMinimumBalanceForRentExemption(context.Context, uint64, rpc.CommitmentType) (uint64, error) {
	return 0, nil
}

func (f *fakeRPC) set(address, owner solana.PublicKey, data []byte) {
	if f.accounts == nil {
		f.accounts = make(map[solana.PublicKey]*rpc.Account)
	}
	f.accounts[address] = &rpc.Account{Owner: owner, Data: rpc.DataBytesOrJSONFromBytes(data)}
}

// key returns a public key of 32 times b.
func key(b byte) solana.PublicKey {
	var k solana.PublicKey
	for i := range k {
		k[i] = b
	}
	return k
}

func encode(t *testing.T, discriminator []byte, values ...any) []byte {
	t.Helper()
	data := slices.Clone(discriminator)
	for _, value := range values {
		encoded, err := bin.MarshalBorsh(value)
		if err != nil {
			t.Fatal(err)
		}
		data = append(data, encoded...)
	}
	return data
}

func TestFetchPoolsInBatches(t *testing.T) {
	fake := &fakeRPC{}
	addresses := make([]solana.PublicKey, 250)
	for i := range addresses {
		addresses[i] = key(byte(i))
		fake.set(addresses[i], dynamicbondingcurve.ProgramID,
			encode(t, dynamicbondingcurve.VirtualPoolDiscriminator, dynamicbondingcurve.PoolState{ActivationPoint: uint64(i)}))
	}
	pools, err := dbc.NewClient(fake).FetchPools(t.Context(), addresses...)
	if err != nil {
		t.Fatal(err)
	}
	if !slices.Equal(fake.batches, []int{100, 100, 50}) {
		t.Errorf("batches = %v", fake.batches)
	}
	for i, pool := range pools {
		if pool.Address != addresses[i] || pool.Data.ActivationPoint != uint64(i) {
			t.Fatalf("pool %d is %s with activation point %d", i, pool.Address, pool.Data.ActivationPoint)
		}
	}
}

// Pools and configs with a transfer hook are accounts of another type.
func TestFetchWithTransferHook(t *testing.T) {
	creator, partner, mint, hook := key(20), key(21), key(22), key(23)
	pool, config := dynamicbondingcurve.PoolState{Creator: creator, BaseMint: mint}, dynamicbondingcurve.PoolConfigState{FeeClaimer: partner}
	fake := &fakeRPC{}
	fake.set(key(1), dynamicbondingcurve.ProgramID, encode(t, dynamicbondingcurve.VirtualPoolDiscriminator, dynamicbondingcurve.PoolState{Creator: creator}))
	fake.set(key(2), dynamicbondingcurve.ProgramID, encode(t, dynamicbondingcurve.TransferHookPoolDiscriminator, pool))
	fake.set(key(3), dynamicbondingcurve.ProgramID, encode(t, dynamicbondingcurve.VirtualPoolDiscriminator, dynamicbondingcurve.PoolState{}))
	fake.set(key(4), dynamicbondingcurve.ProgramID, encode(t, dynamicbondingcurve.PoolConfigDiscriminator, config))
	fake.set(key(5), dynamicbondingcurve.ProgramID, encode(t, dynamicbondingcurve.ConfigWithTransferHookDiscriminator, config, hook, [128]byte{}))
	client := dbc.NewClient(fake)

	pools, err := client.FetchPoolsByCreator(t.Context(), creator)
	if err != nil {
		t.Fatal(err)
	}
	if len(pools) != 2 || pools[0].Address != key(1) || pools[0].HasTransferHook || pools[1].Address != key(2) || !pools[1].HasTransferHook {
		t.Errorf("pools of the creator = %+v", pools)
	}
	launched, err := client.FetchPoolByBaseMint(t.Context(), mint)
	if err != nil || launched.Address != key(2) {
		t.Errorf("pool of the mint = %s, %v", launched.Address, err)
	}
	if _, err := client.FetchPoolByBaseMint(t.Context(), key(9)); !errors.Is(err, dbc.ErrAccountNotFound) {
		t.Errorf("pool of an unknown mint: error = %v", err)
	}
	configs, err := client.FetchConfigsByFeeClaimer(t.Context(), partner)
	if err != nil {
		t.Fatal(err)
	}
	if len(configs) != 2 || !configs[0].TransferHookProgram.IsZero() || configs[1].TransferHookProgram != hook {
		t.Errorf("configs of the partner = %+v", configs)
	}
}

func TestFetchPoolRefused(t *testing.T) {
	fake := &fakeRPC{}
	pool := encode(t, dynamicbondingcurve.VirtualPoolDiscriminator, dynamicbondingcurve.PoolState{})
	fake.set(key(2), solana.SystemProgramID, pool)
	fake.set(key(3), dynamicbondingcurve.ProgramID, nil)
	fake.set(key(4), dynamicbondingcurve.ProgramID, encode(t, dynamicbondingcurve.PoolConfigDiscriminator, dynamicbondingcurve.PoolConfigState{}))
	fake.set(key(5), dynamicbondingcurve.ProgramID, pool[:100])
	tests := []struct {
		name     string
		address  solana.PublicKey
		notFound bool
		message  string
	}{
		{"no account", key(1), true, key(1).String()},
		{"account of another program", key(2), false, "not by the DBC program"},
		{"account without data", key(3), true, key(3).String()},
		{"config", key(4), false, "is not a pool"},
		{"short account", key(5), false, "decode pool"},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			_, err := dbc.NewClient(fake).FetchPool(t.Context(), test.address)
			if err == nil || !strings.Contains(err.Error(), test.message) {
				t.Fatalf("error = %v, want one with %q", err, test.message)
			}
			if errors.Is(err, dbc.ErrAccountNotFound) != test.notFound {
				t.Errorf("error = %v, not found should be %t", err, test.notFound)
			}
		})
	}
}

func TestCommitment(t *testing.T) {
	tests := []struct {
		name    string
		options []dbc.Option
		want    rpc.CommitmentType
	}{
		{"default", nil, rpc.CommitmentConfirmed},
		{"option", []dbc.Option{dbc.WithCommitment(rpc.CommitmentFinalized)}, rpc.CommitmentFinalized},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			fake := &fakeRPC{}
			fake.set(key(1), dynamicbondingcurve.ProgramID, encode(t, dynamicbondingcurve.VirtualPoolDiscriminator, dynamicbondingcurve.PoolState{}))
			client := dbc.NewClient(fake, test.options...)
			if _, err := client.FetchPool(t.Context(), key(1)); err != nil {
				t.Fatal(err)
			}
			if _, err := client.FetchAllConfigs(t.Context()); err != nil {
				t.Fatal(err)
			}
			if want := []rpc.CommitmentType{test.want, test.want, test.want}; !slices.Equal(fake.commitments, want) {
				t.Errorf("commitments = %v, want %v", fake.commitments, want)
			}
		})
	}
}
