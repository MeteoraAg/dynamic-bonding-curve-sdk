package dbc

import (
	"context"
	"fmt"

	bin "github.com/gagliardetto/binary"
	"github.com/gagliardetto/solana-go"
	"github.com/gagliardetto/solana-go/rpc"
	"github.com/gagliardetto/solana-go/sysvar"
)

// FetchClock reads the clock that the program goes by.
func (c *Client) FetchClock(ctx context.Context) (sysvar.Clock, error) {
	accounts, err := c.fetchRaw(ctx, solana.SysVarClockPubkey)
	if err != nil {
		return sysvar.Clock{}, err
	}
	return decodeClock(accounts[0])
}

func decodeClock(account *rpc.Account) (sysvar.Clock, error) {
	var clock sysvar.Clock
	if isEmpty(account) {
		return clock, fmt.Errorf("%w: clock sysvar", ErrAccountNotFound)
	}
	if err := bin.NewBinDecoder(account.Data.GetBinary()).Decode(&clock); err != nil {
		return clock, fmt.Errorf("decode clock: %w", err)
	}
	return clock, nil
}

// CurrentPoint returns the slot or the time, whichever a config with the
// activation type goes by.
func CurrentPoint(clock sysvar.Clock, activationType ActivationType) uint64 {
	if activationType == ActivationTypeSlot {
		return clock.Slot
	}
	return uint64(clock.UnixTimestamp)
}
