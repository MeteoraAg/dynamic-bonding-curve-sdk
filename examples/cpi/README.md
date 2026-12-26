# Dynamic Bonding Curve CPI Example

An [Anchor](https://www.anchor-lang.com) program that calls Dynamic Bonding Curve (DBC). `declare_program!` generates the CPI code from the SDK's IDL, and the tests run against the DBC binary in [`tests/fixtures`](../../packages/dynamic-bonding-curve/tests/fixtures).

| Instruction                                                                    | Calls                                    | Signs the CPI                                                                   |
| ------------------------------------------------------------------------------ | ---------------------------------------- | ------------------------------------------------------------------------------- |
| [`swap`](./src/instructions/swap.rs)                                           | `swap2`                                  | The user                                                                        |
| [`create_pool`](./src/instructions/create_pool.rs)                             | `initialize_virtual_pool_with_spl_token` | The treasury PDA as the creator, the authority, who pays, and the new base mint |
| [`claim_creator_trading_fee`](./src/instructions/claim_creator_trading_fee.rs) | `claim_creator_trading_fee`              | The treasury PDA                                                                |
| [`withdraw`](./src/instructions/withdraw.rs)                                   | `transfer_checked` of the token program  | The treasury PDA                                                                |

The treasury is a PDA of the authority's address. It is the creator of the pools that `create_pool` makes, so the creator's share of their trading fees is its to claim. Create its base and quote token accounts before you claim. Fees go to those accounts, and `withdraw` sends them to the authority. It sends no memo, so the authority's token account must not require one.

## Build and Test

You need Rust and the [Solana CLI](https://solana.com/docs/intro/installation).

```bash
cd examples/cpi
cargo build-sbf
cargo test
```

## Use It in Your Program

1. Copy the instructions you need, and `packages/dynamic-bonding-curve/src/idl/dynamic-bonding-curve/idl.json` as `idls/dynamic_bonding_curve.json` next to your `Cargo.toml`. In this example that file is a link.
2. Set your own program ID in `declare_id!`.
3. Replace the authority check with the rule your program needs. Whoever passes it controls the creator's fees and the treasury's tokens.

Keep these properties when you change the code:

- `Program<'info, DynamicBondingCurve>` pins the program that receives the signatures.
- DBC checks its own accounts, and it pays to any token account it is given. Your program has to check who owns the destination.
- The caller sets the amount limits. Quote off-chain with the SDK and pass the limit in. A limit calculated on-chain from the pool's current price moves with that price and protects nothing.
- Call `reload()` on a token account before you read its balance after a CPI.

## What to Expect from DBC

**The creator owns more than trading fees.** The treasury also has the creator's rights to the surplus, the migration fee, the liquidity positions after migration and any locked vesting tokens, if the config grants them. This example has no instruction for these, and they stay out of reach until your program has one that signs as the treasury. The same applies to `transfer_pool_creator` and to the token's metadata when the config gives its update authority to the creator.

**The config decides the terms.** `create_pool` accepts any config: it sets the quote mint, the fees, the creator's share and the pool creation fee, which the authority pays. If your users launch tokens, require your own config.

- `create_pool` works with SPL Token configs only. It passes no token badge, so the quote mint must be one that DBC accepts without it.
- The two amounts of `claim_creator_trading_fee` are maximums, not minimums. The claim takes the smaller of the maximum and the fee owed, and succeeds when that is zero. Pass `u64::MAX` to claim everything.

**Swaps**

- Some pools need the instructions sysvar as a remaining account. `swap` passes remaining accounts on.
- While the rate limiter of an older pool is active, a buy must be the only swap on the pool in its transaction, no earlier instruction of another program may include the pool account, and your program must be called directly by the transaction.
- The minimum fee on a first swap never applies through CPI, neither to `swap` nor to a pool made by `create_pool`. The swap pays the normal fee without an error.
- An exact-in swap fails when the curve cannot take the whole input, and every swap fails once the curve is complete. Use the partial fill mode of `swap2` to buy up to the end of the curve.
- With wrapped SOL as the quote mint, your client has to wrap and unwrap SOL.

The [CPI guide](https://docs.meteora.ag/developer-guides/dbc/rust-integration/cpi) covers the accounts and errors in more detail. This program is an example and has not been audited.
