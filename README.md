# Dynamic Bonding Curve SDK

TypeScript SDK, Rust crate and Go module for the Meteora Dynamic Bonding Curve
program.

The function reference is in [docs.md](docs.md).

## Installation

```bash
pnpm add @meteora-ag/dynamic-bonding-curve-sdk @solana/kit
# or
npm install @meteora-ag/dynamic-bonding-curve-sdk @solana/kit
```

The SDK is built on [`@solana/kit`](https://github.com/anza-xyz/kit), a peer
dependency. Releases up to 2.0.1 are built on `@solana/web3.js` 1.x; the
changes are listed in [CHANGELOG.md](CHANGELOG.md).

## Client

```typescript
import { createSolanaRpc } from '@solana/kit'
import { DynamicBondingCurveClient } from '@meteora-ag/dynamic-bonding-curve-sdk'

const rpc = createSolanaRpc('https://api.mainnet-beta.solana.com')
const client = new DynamicBondingCurveClient(rpc)
```

`client.pool`, `client.partner`, `client.creator`, and `client.migration`
build the instructions of a transaction; `client.state` reads accounts. The
package root also exports the curve builders, quotes, parameter builders, and
address derivations. The ports of the program's curve, fee, and swap math are
published under `@meteora-ag/dynamic-bonding-curve-sdk/math`.

A builder takes a `TransactionSigner` for each account that signs and an
`Address` for every other account, and returns `{ instructions }` with the
signers attached. Put the instructions in a transaction message, then sign
and send it:

```typescript
import {
    appendTransactionMessageInstructions,
    assertIsTransactionWithBlockhashLifetime,
    createSolanaRpcSubscriptions,
    createTransactionMessage,
    generateKeyPairSigner,
    pipe,
    sendAndConfirmTransactionFactory,
    setTransactionMessageFeePayerSigner,
    setTransactionMessageLifetimeUsingBlockhash,
    signTransactionMessageWithSigners,
    type Instruction,
    type TransactionSigner,
} from '@solana/kit'

const rpcSubscriptions = createSolanaRpcSubscriptions(
    'wss://api.mainnet-beta.solana.com'
)
const sendAndConfirm = sendAndConfirmTransactionFactory({
    rpc,
    rpcSubscriptions,
})

async function send(instructions: Instruction[], feePayer: TransactionSigner) {
    const { value: latestBlockhash } = await rpc.getLatestBlockhash().send()
    const message = pipe(
        createTransactionMessage({ version: 0 }),
        (m) => setTransactionMessageFeePayerSigner(feePayer, m),
        (m) => setTransactionMessageLifetimeUsingBlockhash(latestBlockhash, m),
        (m) => appendTransactionMessageInstructions(instructions, m)
    )
    const transaction = await signTransactionMessageWithSigners(message)
    assertIsTransactionWithBlockhashLifetime(transaction)
    await sendAndConfirm(transaction, { commitment: 'confirmed' })
}
```

The examples below use this `send`.

## Swap

```typescript
import {
    getCurrentPoint,
    NATIVE_MINT,
    prepareSwapAmountParam,
} from '@meteora-ag/dynamic-bonding-curve-sdk'

const amountIn = await prepareSwapAmountParam(1, NATIVE_MINT, rpc)
const virtualPool = await client.state.getPool(pool)
if (!virtualPool) throw new Error('Pool not found')
const config = await client.state.getPoolConfig(virtualPool.poolState.config)
if (!config) throw new Error('Config not found')
const currentPoint = await getCurrentPoint(rpc, config.activationType)

const quote = client.pool.swapQuote({
    virtualPool,
    config,
    swapBaseForQuote: false,
    amountIn,
    slippageBps: 50,
    currentPoint,
})

const { instructions } = await client.pool.swap({
    owner: user,
    amountIn,
    minimumAmountOut: quote.minimumAmountOut,
    swapBaseForQuote: false,
    pool,
    referralTokenAccount: null,
})
await send(instructions, user)
```

## Create a pool

```typescript
const baseMint = await generateKeyPairSigner()
const { instructions } = await client.creator.createPool({
    baseMint,
    config,
    name: 'My Token',
    symbol: 'MYT',
    uri: 'https://example.com/token.json',
    payer: user,
    poolCreator: user,
})
await send(instructions, user)
```

`buildCurve`, `buildCurveWithMarketCap`, and the other curve builders fill in
the config parameters. `client.partner.createConfigAndPool` creates the
config and the pool together; see [docs.md](docs.md#createconfigandpool).

## Claim creator fees

```typescript
const { instructions } = await client.creator.claimCreatorTradingFee({
    creator: user,
    payer: user,
    pool,
    maxBaseAmount: 1_000_000_000n,
    maxQuoteAmount: 1_000_000_000n,
})
await send(instructions, user)
```

## Flow

1. The partner creates a config key for the pool.
2. The creator creates a pool.
3. The pool is tradeable on the Dynamic Bonding Curve.
4. Meteora's migrator service migrates the pool to DAMM v2 once the quote
   reserve reaches the migration quote threshold. Existing pools created with
   `MigrationOption.MET_DAMM` can still graduate to DAMM v1; new configs and
   new pools cannot use that option.
5. The graduated pool is tradeable on DAMM v2. Existing DAMM v1-graduated
   pools remain tradeable on DAMM v1.

### DAMM v1 migration

1. `createDammV1MigrationMetadata`
2. `createLocker` (if the token has locked vesting)
3. `migrateToDammV1`
4. `lockDammV1LpToken` (if `creatorPermanentLockedLiquidityPercentage` or `partnerPermanentLockedLiquidityPercentage` is > 0)
5. `claimDammV1LpToken` (if `creatorLiquidityPercentage` or `partnerLiquidityPercentage` is > 0)

### DAMM v2 migration

1. `createLocker` (if the token has locked vesting)
2. `migrateToDammV2`

The [Manual Migrator UI](https://migrator.meteora.ag) can migrate a pool to
DAMM v1 or DAMM v2 on mainnet and devnet.

## Rust

`dynamic-bonding-curve-commons` in [commons/](commons) is for Rust
integrators such as aggregators. It is not on crates.io; depend on it from
git:

```toml
[dependencies]
dynamic-bonding-curve-commons = { git = "https://github.com/MeteoraAg/dynamic-bonding-curve-sdk" }
```

It needs Anchor 1.2.1 or later and builds against the Solana 3 crates by
default. Anchor does not compile with its `solana-v3` and `solana-v4`
features both on, so a crate on `solana-v4` turns the default off:

```toml
[dependencies]
dynamic-bonding-curve-commons = { git = "https://github.com/MeteoraAg/dynamic-bonding-curve-sdk", default-features = false, features = ["solana-v4"] }
```

It provides the `declare_program!(dynamic_bonding_curve)` types and
instruction structs, PDAs and constants, `quote_exact_in`,
`quote_partial_fill` and `quote_exact_out`, and Token-2022 transfer-fee and
transfer-hook helpers.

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

## Go

The Go SDK in [go/](go) has account readers, instruction builders, curve
builders, quotes and helpers on top of
[solana-go](https://github.com/gagliardetto/solana-go):

```bash
go get github.com/MeteoraAg/dynamic-bonding-curve-sdk/go@latest
```

Usage is in [go/README.md](go/README.md).

## CPI Example

[`examples/cpi`](./examples/cpi) is an Anchor program that calls each
user-facing instruction of Dynamic Bonding Curve by CPI.

## Program addresses

- Mainnet-beta: `dbcij3LWUppWqq96dh6gJWwBifmcGfLSB5D4DuSMaqN`
- Devnet: `dbcij3LWUppWqq96dh6gJWwBifmcGfLSB5D4DuSMaqN`

## Graduated DAMM pool config keys

Accessible via `DAMM_V1_MIGRATION_FEE_ADDRESS[i]` in the SDK.

- `MigrationFeeOption.FixedBps25` == 0: `8f848CEy8eY6PhJ3VcemtBDzPPSD4Vq7aJczLZ3o8MmX`
- `MigrationFeeOption.FixedBps30` == 1: `HBxB8Lf14Yj8pqeJ8C4qDb5ryHL7xwpuykz31BLNYr7S`
- `MigrationFeeOption.FixedBps100` == 2: `7v5vBdUQHTNeqk1HnduiXcgbvCyVEZ612HLmYkQoAkik`
- `MigrationFeeOption.FixedBps200` == 3: `EkvP7d5yKxovj884d2DwmBQbrHUWRLGK6bympzrkXGja`
- `MigrationFeeOption.FixedBps400` == 4: `9EZYAJrcqNWNQzP2trzZesP7XKMHA1jEomHzbRsdX8R2`
- `MigrationFeeOption.FixedBps600` == 5: `8cdKo87jZU2R12KY1BUjjRPwyjgdNjLGqSGQyrDshhud`

Accessible via `DAMM_V2_MIGRATION_FEE_ADDRESS[i]` in the SDK.

- `MigrationFeeOption.FixedBps25` == 0: `7F6dnUcRuyM2TwR8myT1dYypFXpPSxqwKNSFNkxyNESd`
- `MigrationFeeOption.FixedBps30` == 1: `2nHK1kju6XjphBLbNxpM5XRGFj7p9U8vvNzyZiha1z6k`
- `MigrationFeeOption.FixedBps100` == 2: `Hv8Lmzmnju6m7kcokVKvwqz7QPmdX9XfKjJsXz8RXcjp`
- `MigrationFeeOption.FixedBps200` == 3: `2c4cYd4reUYVRAB9kUUkrq55VPyy2FNQ3FDL4o12JXmq`
- `MigrationFeeOption.FixedBps400` == 4: `AkmQWebAwFvWk55wBoCr5D62C6VVDTzi84NJuD9H7cFD`
- `MigrationFeeOption.FixedBps600` == 5: `DbCRBj8McvPYHJG1ukj8RE15h2dCNUdTAESG49XpQ44u`
- `MigrationFeeOption.Customizable` == 6: `A8gMrEPJkacWkcb3DGwtJwTe16HktSEfvwtuDh2MCtck`

## Development

Node 22 and pnpm; Rust per `rust-toolchain.toml`. Tests run on LiteSVM.

```bash
pnpm install
pnpm format:check
pnpm lint
pnpm check-types
pnpm test
pnpm build
pnpm generate   # regenerates src/generated from the IDL

cargo fmt --all -- --check
cargo clippy --workspace --all-targets --locked -- -D warnings
cargo test --workspace --locked
```

## License

This SDK is released under the [MIT License](./LICENSE). The on-chain Dynamic
Bonding Curve, DAMM, and related programs are not covered by this license.
