# Dynamic Bonding Curve CPI Example

An [Anchor](https://www.anchor-lang.com) program with one instruction for each user-facing instruction of Dynamic Bonding Curve (DBC). Each has the same name and arguments, and the user's wallet signs. `declare_program!` generates the CPI code from the SDK's IDL, and the tests run against the DBC binary in [`tests/fixtures`](../../packages/dynamic-bonding-curve/tests/fixtures).

| Area                      | Instruction                                                                                                                          | What it does                                            |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------- |
| Swap                      | [`swap2`](./src/instructions/swap2.rs)                                                                                               | Swaps on a pool and returns the amount received         |
|                           | [`swap2_with_transfer_hook`](./src/instructions/swap2_with_transfer_hook.rs)                                                         | The same on a transfer hook pool                        |
| Partner setup             | [`create_partner_metadata`](./src/instructions/create_partner_metadata.rs)                                                           | Publishes the partner's name, website and logo          |
|                           | [`create_config2`](./src/instructions/create_config2.rs)                                                                             | Creates a config, which sets the terms of its pools     |
|                           | [`create_config_with_transfer_hook`](./src/instructions/create_config_with_transfer_hook.rs)                                         | Creates a config for base mints with a transfer hook    |
| Pool creation             | [`initialize_virtual_pool_with_spl_token`](./src/instructions/initialize_virtual_pool_with_spl_token.rs)                             | Launches an SPL Token and its pool                      |
|                           | [`initialize_virtual_pool_with_token2022`](./src/instructions/initialize_virtual_pool_with_token2022.rs)                             | Launches a Token 2022 token and its pool                |
|                           | [`initialize_virtual_pool_with_token2022_transfer_hook`](./src/instructions/initialize_virtual_pool_with_token2022_transfer_hook.rs) | Launches a token with a transfer hook and its pool      |
|                           | [`create_virtual_pool_metadata`](./src/instructions/create_virtual_pool_metadata.rs)                                                 | Publishes the pool's name, website and logo             |
|                           | [`transfer_pool_creator`](./src/instructions/transfer_pool_creator.rs)                                                               | Hands the creator's rights to another wallet            |
| Fees and withdrawals      | [`claim_trading_fee2`](./src/instructions/claim_trading_fee2.rs)                                                                     | Claims the partner's trading fees                       |
|                           | [`claim_creator_trading_fee2`](./src/instructions/claim_creator_trading_fee2.rs)                                                     | Claims the creator's trading fees                       |
|                           | [`claim_partner_pool_creation_fee`](./src/instructions/claim_partner_pool_creation_fee.rs)                                           | Claims the partner's share of the pool creation fee     |
|                           | [`partner_withdraw_surplus`](./src/instructions/partner_withdraw_surplus.rs)                                                         | Withdraws the partner's surplus                         |
|                           | [`creator_withdraw_surplus`](./src/instructions/creator_withdraw_surplus.rs)                                                         | Withdraws the creator's surplus                         |
|                           | [`withdraw_migration_fee`](./src/instructions/withdraw_migration_fee.rs)                                                             | Withdraws the partner's or the creator's migration fee  |
|                           | [`withdraw_leftover`](./src/instructions/withdraw_leftover.rs)                                                                       | Sends the leftover base tokens to the leftover receiver |
| After the curve completes | [`create_locker`](./src/instructions/create_locker.rs)                                                                               | Locks the creator's vesting tokens                      |
|                           | [`migration_damm_v2`](./src/instructions/migration_damm_v2.rs)                                                                       | Moves the pool's liquidity to DAMM v2                   |

Admin and operator instructions, the migration to DAMM v1 and older versions that have a newer one are left out.

## Remaining Accounts

The client passes these after the accounts of the instruction. The other instructions take none.

| Instruction                                                                            | Remaining accounts                                                                                                                   |
| -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `create_config2`, `create_config_with_transfer_hook`, `initialize_virtual_pool_with_*` | The token badge of the quote mint, if DBC needs one for it                                                                           |
| `swap2`                                                                                | The instructions sysvar, for a buy while the pool's rate limiter is active                                                           |
| `swap2_with_transfer_hook`                                                             | The same sysvar, then the transfer hook accounts of the base mint, and those once more when a referral fee is paid in the base token |
| `claim_trading_fee2`, `claim_creator_trading_fee2`                                     | The transfer hook accounts of the base mint, for a transfer hook pool                                                                |
| `transfer_pool_creator`                                                                | The migration metadata, for a pool that migrated to DAMM v1                                                                          |
| `migration_damm_v2`                                                                    | The DAMM v2 config for the migration fee option of the pool's config                                                                 |

`transfer_hook_accounts_info` tells DBC how many hook accounts there are. Describe them as a `TransferHookBase` slice, and the ones for the referral fee as a `TransferHookBaseReferral` slice.

## Build and Test

You need Rust and the [Solana CLI](https://solana.com/docs/intro/installation) 4.1 or later. `--arch v3` builds for SBPF version 3, the only version that mainnet accepts for new programs.

```bash
cd examples/cpi
cargo build-sbf --arch v3
cargo test
```

`idls/dynamic_bonding_curve.json` is a symbolic link. If Git checked it out as a text file, which it can do on Windows, replace it with a copy of the file it points to.

## Use It in Your Program

1. Copy the instructions you need, and `packages/dynamic-bonding-curve/src/idl/dynamic-bonding-curve/idl.json` as `idls/dynamic_bonding_curve.json` next to your `Cargo.toml`. In this example that file is a link.
2. Add [`declare_program!(dynamic_bonding_curve);`](https://www.anchor-lang.com/docs/features/declare-program) to your `lib.rs` and the dependencies of [`Cargo.toml`](./Cargo.toml) to yours. The instruction files import `crate::dynamic_bonding_curve`, the module it generates from the IDL.
3. Set your own program ID in `declare_id!`.

Keep these properties when you change the code:

- `Program<'info, DynamicBondingCurve>` pins the program that receives the user's signature.
- The caller sets the amount limits. Quote off-chain with the SDK and pass the limit in.
- Call `reload()` on a token account before you read its balance after a CPI.
- When a PDA of your program is the partner or the creator, sign with `CpiContext::new_with_signer` and its seeds. DBC pays fees to any token account it is given, so check who owns the destination.

## What to Expect from DBC

- The config sets the quote mint, fees and creator's share. If your users launch tokens, require your own config.
- While the rate limiter of an older pool is active, a buy must be the only swap on the pool in its transaction, no earlier instruction of another program may include the pool account, and the transaction must call your program directly.
- The minimum fee on a first swap never applies through CPI. The swap pays the normal fee without an error.
- An exact-in swap fails when the curve cannot take the whole input. Use partial fill mode to buy up to the end of the curve.
- With wrapped SOL as the quote mint, your client has to wrap and unwrap SOL.
- When the base mint takes a transfer fee, the leftover receiver has to sign `withdraw_leftover`. The IDL does not mark `leftover_receiver` as a signer, so your client has to.
- `migration_damm_v2` needs a higher compute limit than the default.

The [CPI guide](https://docs.meteora.ag/developer-guides/dbc/rust-integration/cpi) covers the accounts and errors in more detail. This program is an example and has not been audited.
