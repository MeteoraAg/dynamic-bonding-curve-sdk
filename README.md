# Meteora Dynamic Bonding Curve SDK

A TypeScript SDK for interacting with the Dynamic Bonding Curve on Meteora.

## Overview

This SDK provides a set of tools and methods to interact with the [Meteora Dynamic Bonding Curve](https://docs.meteora.ag/developer-guides/dbc). It lets developers create and manage dynamic bonding curves with custom configurations and fee structures.

## Installation

```bash
npm install @meteora-ag/dynamic-bonding-curve-sdk
# or
pnpm install @meteora-ag/dynamic-bonding-curve-sdk
# or
yarn add @meteora-ag/dynamic-bonding-curve-sdk
```

## Initialization

```typescript
import { createSolanaRpc } from '@solana/kit'
import { DynamicBondingCurveClient } from '@meteora-ag/dynamic-bonding-curve-sdk'

const rpc = createSolanaRpc('https://api.mainnet-beta.solana.com')
const client = new DynamicBondingCurveClient(rpc)
```

## Usage

Refer to the [docs](./docs.md) for how to use the functions.

The package root exports the client, the curve builders, quotes, parameter builders, and address derivations. The ports of the program's curve, fee, and swap math (dynamic-bonding-curve 0.2.2) are published under a separate entry:

```typescript
import {
    getFeeMode,
    getSwapResultFromExactInput,
} from '@meteora-ag/dynamic-bonding-curve-sdk/math'
```

## Flow

The generic flow of how Dynamic Bonding Curve works is as follows:

1. The partner creates a config key for the pool.
2. The creator creates a pool.
3. The pool is tradeable on the Dynamic Bonding Curve.
4. Meteora's migrator service migrates the pool to DAMM V2 based on the config key once the quote reserve reaches the migration quote threshold. Existing DBC pools created with `MigrationOption.MET_DAMM` can still graduate to DAMM V1; new configs and new pools cannot use that option.
5. The graduated pool is tradeable on DAMM V2. Existing DAMM V1-graduated pools remain tradeable on DAMM V1.

## Flow of migration

### DAMM V1

1. `createDammV1MigrationMetadata`
2. `createLocker` (if the token has locked vesting)
3. `migrateToDammV1`
4. `lockDammV1LpToken` (if `creatorPermanentLockedLiquidityPercentage` or `partnerPermanentLockedLiquidityPercentage` is >0)
5. `claimDammV1LpToken` (if `creatorLiquidityPercentage` or `partnerLiquidityPercentage` is >0)

### DAMM V2

1. `createLocker` (if the token has locked vesting)
2. `migrateToDammV2`

## Rust

`dynamic-bonding-curve-commons` in [commons/](./commons) is for Rust integrators such as aggregators. It is not on crates.io; depend on it from git:

```toml
[dependencies]
dynamic-bonding-curve-commons = { git = "https://github.com/MeteoraAg/dynamic-bonding-curve-sdk" }
```

It needs Anchor 1.2.1 or later and builds against the Solana 3 crates by default. Anchor does not compile with its `solana-v3` and `solana-v4` features both on, so a crate on `solana-v4` turns the default off:

```toml
[dependencies]
dynamic-bonding-curve-commons = { git = "https://github.com/MeteoraAg/dynamic-bonding-curve-sdk", default-features = false, features = ["solana-v4"] }
```

It provides the `declare_program!(dynamic_bonding_curve)` types and instruction structs, PDAs and constants, `quote_exact_in`, `quote_partial_fill` and `quote_exact_out`, and Token-2022 transfer-fee and transfer-hook helpers.

```rust
use dynamic_bonding_curve_commons::{anchor_lang::AccountDeserialize, *};

let pool = VirtualPool::try_deserialize(&mut pool_account_data.as_slice())?;
let config = PoolConfig::try_deserialize(&mut config_account_data.as_slice())?;
let quote = quote_exact_in(QuoteExactInParams {
    pool: &pool.pool_state,
    config: &config,
    input_amount,
    swap_base_for_quote,
    has_referral: false,
    eligible_for_first_swap_with_min_fee: false,
    clock: &clock,
    input_mint_data: &input_mint_account_data,
    output_mint_data: &output_mint_account_data,
})?;
```

## CPI Example

[`examples/cpi`](./examples/cpi) is an Anchor program that calls each user-facing instruction of Dynamic Bonding Curve by CPI.

## Test

```bash
pnpm test
```

## Manual Migrator

We have created a [Manual Migrator UI](https://migrator.meteora.ag) that allows you to manually migrate a pool to either DAMM V1 or DAMM V2. Compatible with both Mainnet and Devnet pools.

## Program Address

- Mainnet-beta: dbcij3LWUppWqq96dh6gJWwBifmcGfLSB5D4DuSMaqN
- Devnet: dbcij3LWUppWqq96dh6gJWwBifmcGfLSB5D4DuSMaqN

## Graduated DAMM Pool Config Keys

Accessible via `DAMM_V1_MIGRATION_FEE_ADDRESS[i]` in the SDK.

- MigrationFeeOption.FixedBps25 == 0: 8f848CEy8eY6PhJ3VcemtBDzPPSD4Vq7aJczLZ3o8MmX
- MigrationFeeOption.FixedBps30 == 1: HBxB8Lf14Yj8pqeJ8C4qDb5ryHL7xwpuykz31BLNYr7S
- MigrationFeeOption.FixedBps100 == 2: 7v5vBdUQHTNeqk1HnduiXcgbvCyVEZ612HLmYkQoAkik
- MigrationFeeOption.FixedBps200 == 3: EkvP7d5yKxovj884d2DwmBQbrHUWRLGK6bympzrkXGja
- MigrationFeeOption.FixedBps400 == 4: 9EZYAJrcqNWNQzP2trzZesP7XKMHA1jEomHzbRsdX8R2
- MigrationFeeOption.FixedBps600 == 5: 8cdKo87jZU2R12KY1BUjjRPwyjgdNjLGqSGQyrDshhud

Accessible via `DAMM_V2_MIGRATION_FEE_ADDRESS[i]` in the SDK.

- MigrationFeeOption.FixedBps25 == 0: 7F6dnUcRuyM2TwR8myT1dYypFXpPSxqwKNSFNkxyNESd
- MigrationFeeOption.FixedBps30 == 1: 2nHK1kju6XjphBLbNxpM5XRGFj7p9U8vvNzyZiha1z6k
- MigrationFeeOption.FixedBps100 == 2: Hv8Lmzmnju6m7kcokVKvwqz7QPmdX9XfKjJsXz8RXcjp
- MigrationFeeOption.FixedBps200 == 3: 2c4cYd4reUYVRAB9kUUkrq55VPyy2FNQ3FDL4o12JXmq
- MigrationFeeOption.FixedBps400 == 4: AkmQWebAwFvWk55wBoCr5D62C6VVDTzi84NJuD9H7cFD
- MigrationFeeOption.FixedBps600 == 5: DbCRBj8McvPYHJG1ukj8RE15h2dCNUdTAESG49XpQ44u
- MigrationFeeOption.Customizable == 6: A8gMrEPJkacWkcb3DGwtJwTe16HktSEfvwtuDh2MCtck

## License

This SDK is released under the [MIT License](./LICENSE).

The on-chain Dynamic Bonding Curve, DAMM, and related programs are licensed separately and are not covered by this MIT license.
