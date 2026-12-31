# dynamic-bonding-curve-commons

Off-chain math, quotes, account state, and PDA helpers for the Dynamic Bonding Curve program. The crate is `publish = false`. Depend on it from git.

The `solana-v3` and `solana-v4` features select the Solana crates Anchor builds against, and `solana-v3` is the default. Anchor does not compile with both on, so a crate on Anchor's `solana-v4` feature depends on this one with `default-features = false, features = ["solana-v4"]`. The crate needs Anchor 1.2.1 or later.

`quote_exact_in`, `quote_partial_fill` and `quote_exact_out` follow the three modes of the on-chain `swap2`, trading and transfer fees included. They are snapshot calculations: each returns the next price, but does not apply the reserve, fee and dynamic-fee writes of the swap. Fetch the pool again before quoting another swap. Pass `pool_state` of a `VirtualPool` or `TransferHookPool`, and the `PoolConfig`, which a transfer hook pool holds as `config` of its `ConfigWithTransferHook`. The result has the amounts of the `EvtSwap2` and `EvtSwap3` events under the same names: compare `excluded_transfer_fee_amount_out` with a minimum output, and `included_transfer_fee_amount_in` with a maximum input.

Set `eligible_for_first_swap_with_min_fee` only for the first swap of a pool, sent in the transaction that creates it, when the config enables it. A swap with a referral does not get the minimum fee.

The quotes do not check what depends on the transaction, such as slippage limits and the rate limiter's one swap per transaction.

A swap of a pool with the rate limiter, while it applies, and a first swap with the minimum fee pass the instructions sysvar as a remaining account. A transfer hook pool swaps with `swap2_with_transfer_hook`, and `get_extra_account_metas_for_transfer_hook` gives the accounts of its hook.

`dynamic_bonding_curve::client::{accounts, args}` from `declare_program!` give each instruction's accounts and arguments. There is no RPC client and no higher-level instruction builder.

Pinned to DBC release 0.2.2. The LiteSVM tests load the binaries under `tests/fixtures/` at the repository root.
