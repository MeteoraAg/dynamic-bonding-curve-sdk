package dbc_test

import (
	"testing"

	"github.com/gagliardetto/solana-go"

	"github.com/MeteoraAg/dynamic-bonding-curve-sdk/go/dbc"
	"github.com/MeteoraAg/dynamic-bonding-curve-sdk/go/dynamicbondingcurve"
)

func TestAddresses(t *testing.T) {
	a, b, config := key(1), key(2), key(3)
	tests := []struct {
		name string
		find func() (solana.PublicKey, error)
		want string
	}{
		{"pool", func() (solana.PublicKey, error) { return dbc.FindPoolAddress(config, a, b) }, "9U4SHNah89sWAnXd4sPEQU66zc3ifARK4pHPKP7m4djj"},
		{"pool, mints swapped", func() (solana.PublicKey, error) { return dbc.FindPoolAddress(config, b, a) }, "9U4SHNah89sWAnXd4sPEQU66zc3ifARK4pHPKP7m4djj"},
		{"token vault", func() (solana.PublicKey, error) { return dbc.FindTokenVaultAddress(config, a) }, "Ex8WNhiSSdtUevagipgqzR7XMQMmL2XSwtEws4Ut8eBR"},
		{"pool metadata", func() (solana.PublicKey, error) { return dbc.FindPoolMetadataAddress(a) }, "A1jtgqsSitCBbdpcn31E2gew4ePKaDHAfk4hGUyQDXpg"},
		{"partner metadata", func() (solana.PublicKey, error) { return dbc.FindPartnerMetadataAddress(a) }, "Eqj8b18Nei1i7qFfBj6MhiMBZUAW9b11edVPuVSa8UtM"},
		{"token badge", func() (solana.PublicKey, error) { return dbc.FindTokenBadgeAddress(a) }, "32Mh8RZ8v7eYsfvWz36cjuG5JCtCxmA4mv3ttDZPewkx"},
		{"locker", func() (solana.PublicKey, error) { return dbc.FindLockerAddress(a) }, "2uhBf4wkzeUQ58x1pZJeXya3ER3viwoD2PEowSKQA8Kc"},
		{"DAMM v1 migration metadata", func() (solana.PublicKey, error) { return dbc.FindDammV1MigrationMetadataAddress(a) }, "53ruG8bXbREUfQ2VSMFJ9byuJhgWLp6kQq7mp9sZHmiP"},
		{"DAMM v2 pool", func() (solana.PublicKey, error) { return dbc.FindDammV2PoolAddress(config, a, b) }, "6b3nXTaX1o2feQjbaQNjcoJLEvZcczni6oJHXVqWunzM"},
		{"DAMM v2 pool, mints swapped", func() (solana.PublicKey, error) { return dbc.FindDammV2PoolAddress(config, b, a) }, "6b3nXTaX1o2feQjbaQNjcoJLEvZcczni6oJHXVqWunzM"},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			got, err := test.find()
			if err != nil {
				t.Fatal(err)
			}
			if got.String() != test.want {
				t.Errorf("address = %s, want %s", got, test.want)
			}
		})
	}
}

func TestPoolAuthority(t *testing.T) {
	want, _, err := solana.FindProgramAddress([][]byte{[]byte("pool_authority")}, dynamicbondingcurve.ProgramID)
	if err != nil {
		t.Fatal(err)
	}
	if dbc.PoolAuthority != want {
		t.Errorf("PoolAuthority = %s, want %s", dbc.PoolAuthority, want)
	}
}
