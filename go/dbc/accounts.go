package dbc

import (
	"bytes"
	"context"
	"fmt"
	"slices"

	bin "github.com/gagliardetto/binary"
	"github.com/gagliardetto/solana-go"
	"github.com/gagliardetto/solana-go/rpc"

	"github.com/MeteoraAg/dynamic-bonding-curve-sdk/go/dynamicbondingcurve"
)

// Byte offsets of the fields that accounts are searched by.
const (
	configFeeClaimerOffset = 8 + 32
	poolConfigOffset       = 8 + 64
	poolCreatorOffset      = poolConfigOffset + 32
	poolBaseMintOffset     = poolCreatorOffset + 32
)

// FetchPool reads a pool.
func (c *Client) FetchPool(ctx context.Context, address solana.PublicKey) (Pool, error) {
	return fetchOne(ctx, c, address, decodePool)
}

// FetchPools reads pools, in the order of addresses.
func (c *Client) FetchPools(ctx context.Context, addresses ...solana.PublicKey) ([]Pool, error) {
	return fetchMany(ctx, c, addresses, decodePool)
}

// FetchAllPools reads every pool of the program.
func (c *Client) FetchAllPools(ctx context.Context) ([]Pool, error) {
	return c.searchPools(ctx)
}

// FetchPoolsByConfig reads the pools that were created from a config.
func (c *Client) FetchPoolsByConfig(ctx context.Context, config solana.PublicKey) ([]Pool, error) {
	return c.searchPools(ctx, matchKey(poolConfigOffset, config))
}

// FetchPoolsByCreator reads the pools of a creator.
func (c *Client) FetchPoolsByCreator(ctx context.Context, creator solana.PublicKey) ([]Pool, error) {
	return c.searchPools(ctx, matchKey(poolCreatorOffset, creator))
}

// FetchPoolByBaseMint reads the pool that launched a token.
func (c *Client) FetchPoolByBaseMint(ctx context.Context, baseMint solana.PublicKey) (Pool, error) {
	pools, err := c.searchPools(ctx, matchKey(poolBaseMintOffset, baseMint))
	if err != nil {
		return Pool{}, err
	}
	if len(pools) == 0 {
		return Pool{}, fmt.Errorf("%w: pool of base mint %s", ErrAccountNotFound, baseMint)
	}
	return pools[0], nil
}

// FetchConfig reads a config.
func (c *Client) FetchConfig(ctx context.Context, address solana.PublicKey) (Config, error) {
	return fetchOne(ctx, c, address, decodeConfig)
}

// FetchConfigs reads configs, in the order of addresses.
func (c *Client) FetchConfigs(ctx context.Context, addresses ...solana.PublicKey) ([]Config, error) {
	return fetchMany(ctx, c, addresses, decodeConfig)
}

// FetchAllConfigs reads every config of the program.
func (c *Client) FetchAllConfigs(ctx context.Context) ([]Config, error) {
	return c.searchConfigs(ctx)
}

// FetchConfigsByFeeClaimer reads the configs of a partner.
func (c *Client) FetchConfigsByFeeClaimer(ctx context.Context, feeClaimer solana.PublicKey) ([]Config, error) {
	return c.searchConfigs(ctx, matchKey(configFeeClaimerOffset, feeClaimer))
}

// FetchPoolMetadata reads the metadata that a creator stored for a pool.
func (c *Client) FetchPoolMetadata(ctx context.Context, pool solana.PublicKey) (dynamicbondingcurve.VirtualPoolMetadata, error) {
	return fetchDerived[dynamicbondingcurve.VirtualPoolMetadata](ctx, c, pool, FindPoolMetadataAddress)
}

// FetchPartnerMetadata reads the metadata that a fee claimer stored for itself.
func (c *Client) FetchPartnerMetadata(ctx context.Context, feeClaimer solana.PublicKey) (dynamicbondingcurve.PartnerMetadata, error) {
	return fetchDerived[dynamicbondingcurve.PartnerMetadata](ctx, c, feeClaimer, FindPartnerMetadataAddress)
}

// FetchTokenBadge reads the badge that allows a quote mint with extensions that
// the program does not take from everyone.
func (c *Client) FetchTokenBadge(ctx context.Context, mint solana.PublicKey) (dynamicbondingcurve.TokenBadge, error) {
	return fetchDerived[dynamicbondingcurve.TokenBadge](ctx, c, mint, FindTokenBadgeAddress)
}

// FetchDammV1MigrationMetadata reads the record of a pool's migration to DAMM
// v1.
func (c *Client) FetchDammV1MigrationMetadata(ctx context.Context, pool solana.PublicKey) (dynamicbondingcurve.MeteoraDammMigrationMetadata, error) {
	return fetchDerived[dynamicbondingcurve.MeteoraDammMigrationMetadata](ctx, c, pool, FindDammV1MigrationMetadataAddress)
}

// searchPools reads the pools that match filters, from configs with and without
// a transfer hook.
func (c *Client) searchPools(ctx context.Context, filters ...rpc.RPCFilter) ([]Pool, error) {
	return search(ctx, c, decodePool, filters, dynamicbondingcurve.VirtualPoolDiscriminator, dynamicbondingcurve.TransferHookPoolDiscriminator)
}

// searchConfigs reads the configs that match filters, with and without a
// transfer hook.
func (c *Client) searchConfigs(ctx context.Context, filters ...rpc.RPCFilter) ([]Config, error) {
	return search(ctx, c, decodeConfig, filters, dynamicbondingcurve.PoolConfigDiscriminator, dynamicbondingcurve.ConfigWithTransferHookDiscriminator)
}

func decodePool(address solana.PublicKey, raw *rpc.Account) (Pool, error) {
	data, err := programData(address, raw)
	if err != nil {
		return Pool{}, err
	}
	pool := Pool{Address: address}
	switch {
	case bytes.HasPrefix(data, dynamicbondingcurve.VirtualPoolDiscriminator):
	case bytes.HasPrefix(data, dynamicbondingcurve.TransferHookPoolDiscriminator):
		pool.HasTransferHook = true
	default:
		return Pool{}, fmt.Errorf("account %s is not a pool", address)
	}
	if err := bin.NewBorshDecoder(data[len(dynamicbondingcurve.VirtualPoolDiscriminator):]).Decode(&pool.Data); err != nil {
		return Pool{}, fmt.Errorf("decode pool %s: %w", address, err)
	}
	return pool, nil
}

func decodeConfig(address solana.PublicKey, raw *rpc.Account) (Config, error) {
	data, err := programData(address, raw)
	if err != nil {
		return Config{}, err
	}
	config := Config{Address: address}
	switch {
	case bytes.HasPrefix(data, dynamicbondingcurve.PoolConfigDiscriminator):
		err = bin.NewBorshDecoder(data[len(dynamicbondingcurve.PoolConfigDiscriminator):]).Decode(&config.Data)
	case bytes.HasPrefix(data, dynamicbondingcurve.ConfigWithTransferHookDiscriminator):
		var account dynamicbondingcurve.ConfigWithTransferHook
		err = bin.NewBorshDecoder(data).Decode(&account)
		config.Data, config.TransferHookProgram = account.Config, account.TransferHookProgram
	default:
		return Config{}, fmt.Errorf("account %s is not a config", address)
	}
	if err != nil {
		return Config{}, fmt.Errorf("decode config %s: %w", address, err)
	}
	return config, nil
}

// programData returns the data of an account of the program.
func programData(address solana.PublicKey, raw *rpc.Account) ([]byte, error) {
	if isEmpty(raw) {
		return nil, fmt.Errorf("%w: %s", ErrAccountNotFound, address)
	}
	if raw.Owner != dynamicbondingcurve.ProgramID {
		return nil, fmt.Errorf("account %s is owned by %s, not by the DBC program", address, raw.Owner)
	}
	return raw.Data.GetBinary(), nil
}

func (c *Client) fetchRaw(ctx context.Context, addresses ...solana.PublicKey) ([]*rpc.Account, error) {
	accounts := make([]*rpc.Account, 0, len(addresses))
	for batch := range slices.Chunk(addresses, maxMultipleAccounts) {
		result, err := c.rpc.GetMultipleAccountsWithOpts(ctx, batch, &rpc.GetMultipleAccountsOpts{
			Commitment: c.commitment,
			Encoding:   solana.EncodingBase64,
		})
		if err != nil {
			return nil, fmt.Errorf("fetch accounts: %w", err)
		}
		accounts = append(accounts, result.Value...)
	}
	return accounts, nil
}

type decoder[T any] func(address solana.PublicKey, raw *rpc.Account) (T, error)

func fetchOne[T any](ctx context.Context, c *Client, address solana.PublicKey, decode decoder[T]) (T, error) {
	raw, err := c.fetchRaw(ctx, address)
	if err != nil {
		var zero T
		return zero, err
	}
	return decode(address, raw[0])
}

func fetchMany[T any](ctx context.Context, c *Client, addresses []solana.PublicKey, decode decoder[T]) ([]T, error) {
	raw, err := c.fetchRaw(ctx, addresses...)
	if err != nil {
		return nil, err
	}
	accounts := make([]T, len(raw))
	for i, account := range raw {
		if accounts[i], err = decode(addresses[i], account); err != nil {
			return nil, err
		}
	}
	return accounts, nil
}

// fetchDerived reads the account whose address find derives from key.
func fetchDerived[T any](ctx context.Context, c *Client, key solana.PublicKey, find func(solana.PublicKey) (solana.PublicKey, error)) (T, error) {
	address, err := find(key)
	if err != nil {
		var zero T
		return zero, err
	}
	return fetchOne(ctx, c, address, func(address solana.PublicKey, raw *rpc.Account) (T, error) {
		var account T
		data, err := programData(address, raw)
		if err != nil {
			return account, err
		}
		if err := bin.NewBorshDecoder(data).Decode(&account); err != nil {
			return account, fmt.Errorf("decode account %s: %w", address, err)
		}
		return account, nil
	})
}

// search reads the accounts that have one of the discriminators and match
// filters.
func search[T any](ctx context.Context, c *Client, decode decoder[T], filters []rpc.RPCFilter, discriminators ...[]byte) ([]T, error) {
	var accounts []T
	for _, discriminator := range discriminators {
		raw, err := c.rpc.GetProgramAccountsWithOpts(ctx, dynamicbondingcurve.ProgramID, &rpc.GetProgramAccountsOpts{
			Commitment: c.commitment,
			Encoding:   solana.EncodingBase64,
			Filters: append([]rpc.RPCFilter{{
				Memcmp: &rpc.RPCFilterMemcmp{Offset: 0, Bytes: discriminator},
			}}, filters...),
		})
		if err != nil {
			return nil, fmt.Errorf("fetch program accounts: %w", err)
		}
		for _, keyed := range raw {
			account, err := decode(keyed.Pubkey, keyed.Account)
			if err != nil {
				return nil, err
			}
			accounts = append(accounts, account)
		}
	}
	return accounts, nil
}

// isEmpty tells if an address has no account. One that was only sent lamports
// has none yet.
func isEmpty(account *rpc.Account) bool {
	return account == nil || len(account.Data.GetBinary()) == 0
}

func matchKey(offset uint64, key solana.PublicKey) rpc.RPCFilter {
	return rpc.RPCFilter{Memcmp: &rpc.RPCFilterMemcmp{Offset: offset, Bytes: key[:]}}
}

func checkPoolConfig(pool Pool, config Config) error {
	if pool.Data.Config != config.Address {
		return fmt.Errorf("%w: the pool is from config %s, not %s", ErrInvalidParameter, pool.Data.Config, config.Address)
	}
	return nil
}
