# Changelog

All notable changes to the Dynamic Bonding Curve SDK will be documented in this file.

## go [0.1.0] - [PR #148](https://github.com/MeteoraAg/dynamic-bonding-curve-sdk/pull/148)

### Added

- Added a Go SDK for DBC release 0.2.2, `github.com/MeteoraAg/dynamic-bonding-curve-sdk/go`. It is built on `solana-go` and released with tags of the form `go/v0.1.0`.
- Added the `dynamicbondingcurve` package with the program's accounts, events, errors and instructions, generated from the same IDL as the TypeScript SDK. It leaves out the operator and admin instructions.
- Added the `dbc` package with a client that reads accounts and builds the instructions to create configs and pools, buy in the launch transaction, swap, claim fees, withdraw surplus and migration fees, and migrate to DAMM v2. It covers Token-2022 tokens with a transfer fee or a transfer hook.
- Added quotes for the three modes of a swap and the six curve builders, which match the TypeScript SDK and the program.
- Added helpers for prices, slippage, base and dynamic fees, vesting, curve progress, trading fees, surplus, and how the supply and the migrated amounts are divided.

## commons [0.1.0] - [PR #145](https://github.com/MeteoraAg/dynamic-bonding-curve-sdk/pull/145)

### Added

- Added `dynamic-bonding-curve-commons` crate for DBC release 0.2.2. It is not published to crates.io, depend on it from git. It replaces the `dynamic-bonding-curve-sdk` crate of the DBC program repository.
- Added `declare_program!(dynamic_bonding_curve)` types and instruction structs, generated from the same IDL as the TypeScript SDK.
- Added `quote_exact_in()`, `quote_partial_fill()` and `quote_exact_out()` to quote the three modes of a swap. They cover the curve, the base fee schedules, rate limiter, dynamic fee, collect fee mode, referral, first swap with the minimum fee, activation type and Token-2022 transfer fee. Unlike the replaced crate, `quote_exact_out()` takes a referral.
- Added Token-2022 transfer fee helpers and `get_extra_account_metas_for_transfer_hook()` for transfer hook pools.
- Added PDA helpers, program constants and `PoolError`.

## [Unreleased]

### Deprecated

- `createDammV1MigrationMetadata`, `migrateToDammV1` and `lockDammV1LpToken`. DAMM v1 creates no pools and locks no LP tokens from release 0.6.0, so a pool can only migrate to DAMM v2.

## [3.0.2] - 2026-12-29

### Changed

- The repository now holds only this package, at its root, so the links in `package.json` changed.

### Fixed

- `buildCurveWithTwoSegments`, `buildCurveWithMidPrice`, `buildCurveWithLiquidityWeights` and `buildCurveWithCustomSqrtPrices` accept a `leftover` of 0. They threw `leftover is too small to cover the migration base rounding` for most inputs. The curve now gives up the base that the rounding needs, usually less than one token. A `leftover` that was only set to avoid the error can go back to 0.
- `partnerWithdrawSurplus`, `creatorWithdrawSurplus`, `partnerWithdrawMigrationFee` and `creatorWithdrawMigrationFee` can be combined in one transaction for a wallet that has a wrapped SOL account. With a SOL quote, the second withdrawal failed with `AccountNotInitialized`.
- `swap2WithTransferHook`, `claimPartnerTradingFee2` and `claimCreatorTradingFee2` work for a transfer hook that has no list of extra accounts. The transactions failed with `MissingRemainingAccountForTransferHook`.
- `getLockedVestingParams`, and `lockedVesting` in the curve builders, split the vested amount over the periods in the smallest unit of the token. They rounded each period down to whole tokens and moved the rest to the cliff, and a schedule that vests less than one token per period unlocked everything there. For an amount that does not divide evenly, `amountPerPeriod` is now slightly higher and `cliffUnlockAmount` lower.
- `validateConfigParameters`, which every config creation runs, rejects a fractional `creatorTradingFeePercentage`, `poolFeeBps`, `compoundingFeeBps`, `transferFeeBasisPoints`, `sqrtPriceStepBps`, `schedulerExpirationDuration`, or liquidity vesting `bpsPerPeriod` or `frequency`. The config was created with the fraction cut off.

## [3.0.1] - 2026-12-26

### Changed

- `publishConfig.access` is `public`, so a scoped publish does not need `--access public`.
- The package exports `./package.json`.

### Removed

- Removed `typescript` from `peerDependencies`. Consumers do not need TypeScript to use the SDK.
- The published package no longer includes source maps.

## [3.0.0] - 2026-12-15

### Added

- A client generated from the IDL with Codama, exported next to the services. For each instruction of the program it has a builder and a parser (`get<Name>Instruction`, `parse<Name>Instruction`), for each account a decoder and fetchers (`decode<Name>`, `fetch<Name>`, `fetchAll<Name>`), and for each event a decoder (`get<Name>EventDecoder`), with the program's errors as `DYNAMIC_BONDING_CURVE_ERROR__<NAME>`.
- The constants `DEFAULT_ADDRESS`, `NATIVE_MINT` and `NATIVE_MINT_2022`, and the types `DbcRpc` and `ProgramAccount`. `getTransferFeeConfig` on `./math`.
- `swap`, `swap2` and `swap2WithTransferHook` take an optional `receiver`. The output goes to the receiver's associated token account, which the payer creates when it is missing. The input still comes from `owner`, who signs. A receiver other than `owner` gets a SOL output as SOL, with the rent of the temporary wrapped SOL account it goes through (PR #121, seekdaseek).

### Changed

- The SDK is built on `@solana/kit`, which is a peer dependency. Every function that took or returned a type of `@solana/web3.js`, `@coral-xyz/anchor`, `@solana/spl-token` or `bn.js` has a new signature, so this release is breaking for all callers.
- `new DynamicBondingCurveClient(rpc)` takes a Kit RPC in place of a `Connection` and a commitment. Reads use the default commitment of the RPC. `getTokenType` and `getSwapQuoteTransferFees` take the RPC and no commitment.
- The builders return `{ instructions }`, the Kit instructions of one transaction, in place of a `Transaction`. The caller sets the fee payer and the lifetime, signs and sends.
- `createConfigAndPoolWithFirstBuy` and `createConfigAndPoolWithFirstBuyWithTransferHook` return `{ createConfigInstructions, createPoolWithFirstBuyInstructions }` in place of `{ createConfigTx, createPoolWithFirstBuyTx }`. `migrateToDammV2` returns `instructions` in place of `transaction`, and its two position NFT keypairs are `KeyPairSigner`s already attached to the instructions.
- `migrateToDammV1` and `migrateToDammV2` no longer add a compute unit limit, which was 500,000 and 600,000. Set it on the transaction message.
- A builder parameter whose account signs is a `TransactionSigner`, which the builder attaches to its instructions. Every other key is an `Address`. `claimPartnerPoolCreationFee` takes the `feeClaimer` signer. `withdrawLeftover` takes an optional `leftoverReceiver` signer, for a base mint that charges a transfer fee.
- Keys are an `Address` in place of a `PublicKey`, 64-bit and wider integers are a `bigint` in place of a `BN`, and byte arrays are a `ReadonlyUint8Array` in place of a `Buffer` or a `number[]`.
- Number arguments for values the program stores as integers, such as a percentage, a fee in basis points, a period count or a duration, have to be integers. A fractional value throws a `RangeError` in the functions that compute with it, where earlier releases accepted it.
- The account and parameter types are the generated ones, under the same names.
- The `derive*` functions are async.
- The quote functions take a mint as the `Account<Mint>` of `@solana-program/token-2022`, in place of the `Mint` of `@solana/spl-token`.
- Renamed `fromDecimalToBN` to `fromDecimalToBigInt`.

### Removed

- `createDbcProgram`, the `CreateDammV1MigrationMetadataAccounts` type, the `connection`, `commitment` and `program` properties of the client and the `program` property of the services. The client has `rpc`.
- The dependencies `@solana/web3.js`, `@coral-xyz/anchor`, `@solana/spl-token` and `bn.js`.

### Fixed

- `swap2WithTransferHook`, `claimPartnerTradingFee2` and `claimCreatorTradingFee2` resolve the transfer hook's accounts when the same transaction creates the token account that receives the base token. A hook that derives an account from that token account's data made these calls throw (issue #122).

## [2.0.1] - 2026-11-13

### Added

- `getQuoteFromInputAmount` and `getQuoteFromOutputAmount` accept a decoded `PoolConfig` again, for example to quote a creator's first buy on an existing config. A `PoolConfig` uses its stored quote token flag and transfer fee, and a `quoteTokenFlag` that differs from the stored one throws.
- `swapQuote2` overloads by `swapMode`: `ExactIn` and `PartialFill` return a non-optional `minimumAmountOut` and `ExactOut` a non-optional `maximumAmountIn`, so the quote passes straight into `swap2`.
- `getMinBaseFeeNumerator` on `./math`, the program's `PoolFeesConfig::get_min_base_fee_numerator`.
- `ProgramError.InvalidLeftoverAddress`.

### Changed

- `hasReferral` and `eligibleForFirstSwapWithMinFee` are optional on `swapQuote` and `swapQuote2` and default to `false`.
- `dammConfig` is optional on `migrateToDammV2`, `migrateToDammV1`, `lockDammV1LpToken` and `claimDammV1LpToken`. It defaults to the DAMM config of the pool config's `migrationFeeOption`; DAMM v1 has no default for `Customizable`.
- `transferHookProgram` is optional on `createPoolWithTransferHook`, `createPoolWithFirstBuyWithTransferHook` and `createPoolWithPartnerAndCreatorFirstBuyWithTransferHook`, and defaults to the config's.
- `getPercentageSupplyOnMigration` takes an optional `migrationFeePercentage`. `convertToLamports` accepts a `Decimal`.
- Pool and config creation fetch the quote mint, the epoch and the token badge once per call. `createConfigAndPoolWithFirstBuyWithTransferHook` fetched the quote mint four times.
- `swap`, `swap2` and `swap2WithTransferHook` pass the instructions sysvar on every quote-to-base swap of a rate-limiter config instead of reading the clock to decide. The program accepts the sysvar whenever it is passed.
- `migrateToDammV2` no longer pre-checks the quote mint's transfer fee; the program's `migration_damm_v2` enforces it.
- Error messages: `getPoolMigrationQuoteThreshold` and the curve progress methods say `Pool config not found` instead of `Config not found`, and a zero base amount in the compounding migration math throws `Math operation overflow` instead of `Math overflow`.
- Protected helpers on the service classes were merged, renamed or made private. Construct the services through `DynamicBondingCurveClient`; subclassing them is not supported.

### Fixed

- Swap quotes throw `quoteMint must be the decoded Mint account, not its address` (or the same for `baseMint`) when a transfer-fee parameter is a `PublicKey`. They failed inside spl-token with `Cannot read properties of undefined (reading 'length')`.
- `transferHookAccountsInfo` and `transferHookAccounts` are required on `FirstBuyWithTransferHookParams`, `PartnerFirstBuyWithTransferHookParams` and `CreatorFirstBuyWithTransferHookParams`, and the bundled transfer-hook first buys throw a clear error without them. Without them these calls tried to read the hook accounts from the base mint the same transaction creates, and always failed with `Invalid mint`.
- Trading fee claims with a native SOL quote no longer touch the claimer's wrapped SOL account. The fee goes through a temporary wrapped SOL account derived from the claimer and is unwrapped to `receiver`. Before, the claim unwrapped through the claimer's own account and closed it to `receiver`, which also sent any wrapped SOL the claimer held there.
- A second SOL swap in the same transaction, such as `createPoolWithPartnerAndCreatorFirstBuy` with one wallet as partner and creator, failed when that wallet already had a wrapped SOL account, because the first swap closed it. Swaps now always create the wrapped SOL account idempotently.
- u128 casts in the curve math throw `Type cast error`, the program's `TypeCastFailed`, instead of `Math operation overflow`.
- `validateConfigParameters` reports a default `leftoverReceiver` as `Invalid leftover address` instead of `Invalid token supply`, as the program does.
- `buildCurveWithMidPrice` throws `midPrice must be between the initial and migration prices` instead of `Math operation overflow` for a mid price below the initial price.

### Deprecated

- `tokenBadge` on config and pool params. The SDK derives the quote mint's token badge when the mint needs one, and throws when a different address is passed.
- `getSwapResult` on `./math`. Use `swapQuote2`.

## [2.0.0] - 2026-10-10

Syncs the SDK with dynamic-bonding-curve 0.2.2 (audited release, program commit 82054df) and defines the 2.0 public API.

### Added

- `client.partner.createConfig2`. Pass `transferFeeParameters` for a base-mint transfer fee, or `null` when there is none. `0` basis points still creates a `TransferFeeConfig` and is rejected with `MigratedTransferFeeAuthorityOption.Immutable` or `RevokeZeroFee`.
- `TransferFeeWithheldAuthority` and `MigratedTransferFeeAuthorityOption`.
- Swap quotes account for Token-2022 transfer fees and return `includedTransferFeeAmountIn` and `excludedTransferFeeAmountOut`. `getSwapQuoteTransferFees(connection, config, { commitment?, baseMint? })` fetches the quote mint, the base mint when `baseMint` is passed, and the current epoch.
- `getQuoteFromInputAmount` and `getQuoteFromOutputAmount` quote a `buildCurve` result as its pool would be right after `initialize_pool`. `client.pool.swapQuote2` quotes an existing pool and requires `currentPoint`.
- `@meteora-ag/dynamic-bonding-curve-sdk/math`: the ports of the program's curve, fee, transfer fee and swap math, plus `ProgramError`, the program's error strings the SDK throws.
- `QuotePoolConfig`, `QuoteVirtualPool`, `QuotePoolFees`, `QuoteDynamicFee` and `QuoteVolatilityTracker`: the fields the quote math reads. A `PoolConfig` and a `VirtualPool` satisfy them.
- `client.state.getPoolWithKind` and `client.state.getPoolConfigWithKind` fetch an account once and say whether it is the transfer-hook variant.
- `getMigrationQuoteAmountFromThreshold`, `getTransferFeeMigrationPositionSplit`, `EpochTransferFee`, `TransferFeeMigrationPositionSplit` and `PoolFeeSummary` at the package root.
- `rateLimiterApplied` at the package root, for callers who build the swap instruction themselves and need to know whether to pass the instructions sysvar.
- `MAX_DYNAMIC_FEE_PERCENT` and `PARTNER_AND_CREATOR_SURPLUS_SHARE`.
- `getSurplusBreakdown` and `client.state.getPoolSurplus`: the surplus split the program pays on `partnerWithdrawSurplus` and `creatorWithdrawSurplus`, and whether each side has withdrawn.
- `liveCurve` on `./math`: a stored `PoolConfig.curve` up to its first zero point.

### Changed

- `createConfigAndPool` and `createConfigAndPoolWithFirstBuy` always use `createConfig2`. Omitting `transferFeeParameters` is the same as `null`.
- A base transfer fee, or a quote mint with a non-zero transfer fee or a live transfer fee config authority, requires a constant token supply, no locked vesting, `MigrationFeeOption.Customizable` and `MigratedCollectFeeMode.Compounding`. The base fee is Token-2022 only and at most 10%. A partner transfer-fee authority, and a Token-2022 partner token-update authority, require a non-default `feeClaimer`.
- `MigratedCollectFeeMode.Compounding` allows `compoundingFeeBps` of `0`.
- Configs created by program 0.2.2 have `PoolConfig.version` 1 and `transferFeeFlag`. Swap quotes read the base transfer fee from that flag unless `baseMint` or `baseTransferFeeBasisPoints` is passed. A transfer fee is zero when its basis points are 0 or its maximum fee is 0.
- A legacy config (`version` 0) cannot initialize a pool on a quote mint with a non-zero transfer fee or a live transfer fee config authority, and `migrateToDammV2` rejects it when the quote mint's current transfer fee is non-zero. Transfer-hook pool initialization rejects those quote mints at any version.
- Compounding migration deposits round the scaled base up and the quote down.
- Partial-fill quotes throw `Required input amount exceeds the provided amount in` when the reconstructed input is larger than `amountIn`.
- `withdrawLeftover` makes `leftoverReceiver` a signer when the leftover charges a transfer fee.
- Curve builders reserve the program migration base, `ceil(migrationQuoteThreshold * (100 - migrationFee.feePercentage) / 100)`. `buildCurveWithLiquidityWeights` and `buildCurveWithCustomSqrtPrices` use constant product for `Compounding` and concentrated liquidity otherwise, and the last segment of `buildCurveWithLiquidityWeights` now ends exactly at the migration sqrt price. `buildCurveWithTwoSegments` and `buildCurveWithMidPrice` keep a fractional `percentageSupplyOnMigration`.
- Builders throw instead of returning an unusable config: when the migration base, locked vesting and leftover exceed the supply, when no mid price gives positive liquidity, when a fee schedule cannot reach its ending fee, when a period frequency floors to zero, and when a fixed `MigrationFeeOption` is combined with a custom migrated pool base fee mode or market cap scheduler. `getMigratedPoolFeeParams` takes three arguments and requires a market cap scheduler base fee mode exactly when `marketCapFeeSchedulerParams` is set.
- `getFeeSchedulerParams` checks both fees against the program bounds, also when the fee is constant. Exponential schedulers, including the migrated market-cap scheduler, choose `reductionFactor` with the program's Q64 decay so the last period stays at or above the ending fee. `calculateFeeSchedulerEndingBaseFeeBps` uses the program's integer conversion.
- `getLockedVestingParams` and `getLiquidityVestingInfoParams` floor their frequency and reject a duration shorter than the number of periods.
- `validateConfigParameters` takes an options object, checks the curve shape before any curve math runs on it, and only applies the fee-claimer rule when `feeClaimer` is passed.
- Rate-limiter validation checks the fee at `u64::MAX`. Swap quotes reject amounts outside the program's `u64` and `u128` bounds and `slippageBps` outside `[0, 10_000]`.
- Errors that mirror a program error use the program's message: `Math operation overflow`, `Type cast error`, `Pool is completed`, `Amount left is not zero`, `Liquidity in bonding curve is insufficient`, `Invalid collect fee mode`, and so on. `ProgramError` in `./math` lists them.
- `client.state.getPoolConfigsByOwner` filters on the config's fee claimer. It filtered on the leftover receiver since 1.0.
- `getCurveBreakdown` consumes only the remaining threshold on each segment and stops at exact cumulative completion (PR #120, snuff12).
- `getBaseTokenForSwap`, `getMigrationThresholdPrice`, `getSwapAmountWithBuffer`, `getCurveBreakdown` and `getQuoteReserveFromNextSqrtPrice` stop at the first zero point of a stored curve, like the program. `client.state.getPoolBaseTokenCurveProgress` threw `Math operation overflow` once the price reached the last curve point, and at any time for a config whose last point is the migration price.
- `getBaseTokenForSwap`, `getMigrationThresholdPrice` and `getCurveBreakdown` accumulate without a `u64` bound. `getSwapAmountWithBuffer` casts only the amount it keeps, and `validateConfigParameters` casts the swap base with `Type cast error` before it computes the migration amounts.
- The first-buy builders pass the instructions sysvar only when the config enables the first swap with the minimum fee.
- `client.state.getDammV1MigrationMetadata` returns `null` instead of throwing when the account does not exist.
- `client.state.getPoolMetadata(pool)` and `client.state.getPartnerMetadata(feeClaimer)` fetch the metadata PDA and return the account, or `null` when none was created, instead of an array.
- `getTokenType` takes an optional commitment.
- Synced the DAMM v2 IDL and `cp_amm.so` fixture to cp_amm 0.2.5.
- `docs.md` and `CHANGELOG.md` ship in the package.

### Deprecated

- `client.partner.createConfig` in favour of `createConfig2`. `createConfig` and `createConfigWithTransferHook` reject a quote mint with a non-zero transfer fee or a live transfer fee config authority.
- `getRateLimiterParams`. The program rejects `BaseFeeMode.RateLimiter` for new configs.

### Removed

- Helpers nothing referenced: `getAccountData`, `getAccountCreationTimestamp`, `getAccountCreationTimestamps`, `prepareTokenAccountTx`, `cleanUpTokenAccountTx`, `checkRateLimiterApplied`, `validateBalance`, `validateBaseTokenType`, `validateQuoteMintBasic`, `deriveDammV1EventAuthority`, `deriveDammV1PoolAuthority`, `deriveDammV2LockEscrowAddress`, `findAssociatedTokenAddress`, `deriveVaultAddress`, `deriveTokenVaultKey`, `deriveVaultLpMintAddress`, `convertDecimalToBN` (use `fromDecimalToBN`), `mulShr`, `SafeMath.mod`, `getFeeSchedulerMaxBaseFeeNumerator`, `getRateLimiterMinBaseFeeNumerator`, `getDeltaAmountBaseUnsignedUnchecked` and `getDeltaAmountQuoteUnsignedUnchecked` (the `256` variants are the unbounded ones), `BaseFeeHandler.validate`, `getProgram()` on the services (use `program`), and `DynamicBondingCurveClient.create` (the constructor defaults `commitment` to `confirmed`).
- Types nothing used: `SwapQuoteConfig`, `DynamicCurveProgram`, `CreateConfigAccounts`, `InitializeSplPoolAccounts`, `InitializeToken2022PoolAccounts`, `InitializePoolParameters`, `LockEscrow`, `FeeResult`, `ClaimCreatorTradingFeeWithQuoteMintNotSolParams` and `ClaimCreatorTradingFeeWithQuoteMintSolParams`.
- The `jito-ts` dev dependency.

### Breaking Changes

- Import from `@meteora-ag/dynamic-bonding-curve-sdk` or `@meteora-ag/dynamic-bonding-curve-sdk/math`. The package root is an explicit export list and the `exports` map exposes only those two entries. The curve, fee, transfer fee and swap math moved to `./math` (57 functions, among them `calculateBaseToQuoteFromAmountIn`, `getFeeMode`, `getIncludedFeeAmount`, `getFeeNumeratorFromIncludedAmount`, `getSwapResult`, the `getDeltaAmount*` and `getNextSqrtPrice*` functions, `SafeMath`, `mulDiv` and `pow`). `swapQuoteExactIn`, `swapQuoteExactOut`, `swapQuotePartialFill` and `DynamicBondingCurveProgram` are not exported; `swapQuote` stays on the root. Internal helpers such as `getOrCreateATAInstruction`, `unwrapSOLInstruction`, `wrapSOLInstruction`, `deriveMintMetadata`, `derivePositionAddress`, `createDammV1Program`, `getFirstCurve`, `getTwoCurve`, `isDefaultLockedVesting` and the `validate*` building blocks are no longer exported.
- Construct the services through `DynamicBondingCurveClient`. `new PoolService(connection, commitment)` and the same constructor on the other services are no longer supported.
- `CreateConfigParams`, `CreateConfig2Params` and `CreateConfigWithTransferHookParams` declare `config`, `feeClaimer`, `leftoverReceiver`, `quoteMint` and `payer` as required `PublicKey`s.
- Swap quotes for a Token-2022 quote mint require `quoteMint` and `currentEpoch`.
- `getFeeOnAmount` and `splitFees` no longer take `poolFees`. `calculateBaseToQuoteFromAmountOut` and `calculateQuoteToBaseFromAmountOut` return `{ amountIn, nextSqrtPrice }`.
- `createDbcProgram` returns the `Program` instead of `{ program }`. `deriveEscrow` is `deriveLockerEscrowAddress`.
- `getMigratedPoolFeeParams` throws for `MigrationFeeOption.Customizable` when `migratedPoolFee.poolFeeBps` is not set.
- `swap`, `swap2`, `claimPartnerTradingFee`, `claimPartnerTradingFeeToReceiver`, `claimCreatorTradingFee` and `claimCreatorTradingFeeToReceiver` reject transfer-hook pools. Use `swap2WithTransferHook`, `claimPartnerTradingFee2` and `claimCreatorTradingFee2`. Standard pool creation rejects a transfer-hook config, and transfer-hook pool creation rejects a standard config.
- `transferPoolCreator` rejects a `newCreator` equal to `creator`.
- `tempWSolAcc` is gone from `claimPartnerTradingFee` and `claimCreatorTradingFee`. With a native SOL quote the fee is wrapped into the fee claimer's or creator's token account and unwrapped to `receiver`, so only the claimer signs.

## [1.5.13] - 2026-09-24

### Changed

- `tokenQuoteDecimal` now accepts any quote mint decimals, for example 5 for BONK. The program only restricts the base token decimals to 6 to 9, and `tokenBaseDecimal` keeps that restriction. This applies to `buildCurve*`, `createSqrtPrices`, `getPriceFromSqrtPrice`, and `getRateLimiterParams`.

## [1.5.12] - 2026-09-07

### Added

- Added optional `tokenBadge` remaining account support on config and pool creation. Required when the quote mint is not permissionless-supported.
- Added `deriveTokenBadgeAddress` and `getTokenBadgeRemainingAccounts` helpers.
- Added `TokenBadge` account type and `client.state.getTokenBadge`.

### Changed

- Updated the DBC IDL to program version 0.2.1.
- `getOrCreateATAInstruction` and `prepareTokenAccountTx` now accept an optional `commitment` (defaults to `confirmed`) and pass it through to the token account fetch.
- Synced the DAMM v2 IDL and test-validator `cp_amm.so` fixture to cp_amm 0.2.4. DAMM v2 configs now include a `permission` bitmask. Migration tests create a private DAMM v2 config with `CreatePoolWithoutMintValidation` so Token-2022 quote mints that need a DBC token badge can still migrate. Token-2022 wrapped SOL is still rejected.

### Deprecated

- Deprecated `BaseFeeMode.RateLimiter` for new configs and new pools. Existing rate-limiter pools can still be quoted and swapped.
- Deprecated `MigrationOption.MET_DAMM` (DAMM v1) for new configs and new pools. Existing DAMM v1 pools can still migrate.

### Breaking Changes

- `createConfig`, `createPool`, and `buildCurve*` now reject `BaseFeeMode.RateLimiter` and `MigrationOption.MET_DAMM`.
- `getMigratedPoolFeeParams` now rejects `MigrationOption.MET_DAMM`.
- `getBaseFeeParams` no longer takes `tokenQuoteDecimal` or `activationType`. Those arguments were only used to encode RateLimiter params, which this helper now rejects.

## [1.5.11] - 2026-07-30

### Changed

- Updated `StateService` to be a standalone read-only service that no longer extends `DynamicBondingCurveProgram`, removing the circular inheritance between the two.
- Updated `PoolService`, `PartnerService`, `CreatorService`, and `MigrationService` to create their own internal `StateService`, since `StateService` holds no shared state or caching.

### Breaking Changes

- **Service constructors no longer accept a `StateService` argument.** `DynamicBondingCurveProgram`, `PoolService`, `PartnerService`, `CreatorService`, and `MigrationService` are now constructed with `(connection, commitment)` only. Callers passing a third `StateService` argument must drop it; runtime behavior is unchanged because `StateService` is stateless and each service now creates its own.
- **`StateService` no longer inherits `DynamicBondingCurveProgram` members.** It keeps `program` and `getProgram()`, but code relying on inherited members such as `connection`, `poolAuthority`, or `instanceof DynamicBondingCurveProgram` checks must be updated.

## [1.5.10] - 2026-06-08

### Added

- Added `client.pool.getQuoteFromInputAmount` and `client.pool.getQuoteFromOutputAmount` for quoting launch-state swaps before a pool exists.
- Added `SwapQuoteConfig`, `SimulatedQuoteFromInputAmountParams`, and `SimulatedQuoteFromOutputAmountParams` types for pre-pool swap quote simulations.

### Changed

- Updated pool quote simulation to accept either an existing pool config or a `buildCurve` output, deriving `migrationSqrtPrice` when it is not present.

## [1.5.9] - 2026-06-03

### Fixed

- Fixed `StateService` endpoints to correctly fetch both regular and transfer-hook pool and config accounts.

## [1.5.8] - 2026-05-26

### Added

- Added Token-2022 transfer-hook support for DBC pool configs and pools:
    - `client.partner.createConfigWithTransferHook`
    - `client.partner.createConfigAndPoolWithTransferHook`
    - `client.partner.createConfigAndPoolWithFirstBuyWithTransferHook`
    - `client.creator.createPoolWithTransferHook`
    - `client.creator.createPoolWithFirstBuyWithTransferHook`
    - `client.creator.createPoolWithPartnerAndCreatorFirstBuyWithTransferHook`
- Added transfer-hook swap and fee claim endpoints:
    - `client.pool.swap2WithTransferHook`
    - `client.partner.claimPartnerTradingFee2`
    - `client.creator.claimCreatorTradingFee2`
- Added transfer-hook account helper types:
    - `TransferHookAccountsInfo`
    - `TransferHookRemainingAccounts`
    - `FirstBuyWithTransferHookParams`
    - `PartnerFirstBuyWithTransferHookParams`
    - `CreatorFirstBuyWithTransferHookParams`
    - `AccountsType`
- Added account types for transfer-hook program accounts:
    - `ConfigWithTransferHook`
    - `TransferHookPool`
- Added `CreateVirtualPoolMetadataParameters` as an exported IDL-derived type.
- Added `client.partner.createConfigAndPool` and `client.partner.createConfigAndPoolWithFirstBuy` so partner-owned config-and-pool flows live under the partner service.
- Added `client.creator.createPool`, `client.creator.createPoolWithFirstBuy`, and `client.creator.createPoolWithPartnerAndCreatorFirstBuy` so creator-owned pool initialization flows live under the creator service.
- Added `client.partner.claimPartnerTradingFeeToReceiver` and `client.creator.claimCreatorTradingFeeToReceiver` for the non-transfer-hook fee claim flows that do not require `tempWSolAcc`.
- Added test coverage for transfer-hook config creation, pool creation, swaps, first buys, and fee claims using the new `transfer_hook_counter` test program.

### Changed

- Updated the DBC IDL and generated types to include transfer-hook instructions and account layouts.
- Updated DAMM V1, DAMM V2, and Dynamic Vault IDLs and generated types.
- Updated `DynamicBondingCurveClient` so all services share one `StateService` instance.
- Updated `StateService.getPoolConfig` to fetch both regular `poolConfig` accounts and transfer-hook config accounts.
- Updated `StateService.getPool` to fetch both regular `virtualPool` accounts and transfer-hook pool accounts.
- Updated swap quote math and state helpers to read virtual pool fields from the new nested `poolState` layout.
- Updated `buildCurve*` helpers to accept `token.tokenAuthorityOption` and map it to the on-chain `tokenUpdateAuthority` field.
- Renamed `createVaultProgram` to `createDynamicVaultProgram` to match the Dynamic Vault IDL naming.
- Renamed internal/public DAMM V1 and Dynamic Vault generated IDL program types from `DammV1` and `DynamicVault` to `Amm` and `Vault`.
- Updated validator and CI setup to use the `mercurial_vault.so` fixture and include the `transfer_hook_counter.so` fixture.
- Reworked `docs.md` with the current SDK service layout and transfer-hook function documentation.
- Updated `getMigratedPoolMarketCapFeeSchedulerParams` and `MigratedPoolMarketCapFeeSchedulerParams` to use `priceMultiple` directly.

### Breaking Changes

- **Pool creation methods moved service namespaces.** Existing callers must update:
    - `client.pool.createPool(...)` -> `client.creator.createPool(...)`
    - `client.pool.createPoolWithFirstBuy(...)` -> `client.creator.createPoolWithFirstBuy(...)`
    - `client.pool.createPoolWithPartnerAndCreatorFirstBuy(...)` -> `client.creator.createPoolWithPartnerAndCreatorFirstBuy(...)`
    - `client.pool.createConfigAndPool(...)` -> `client.partner.createConfigAndPool(...)`
    - `client.pool.createConfigAndPoolWithFirstBuy(...)` -> `client.partner.createConfigAndPoolWithFirstBuy(...)`
- **Pool address params were renamed from `virtualPool` to `pool` across SDK request types.** Update call sites for:
    - `CreateLockerParams`
    - `WithdrawLeftoverParams`
    - `MigrateToDammV1Params`
    - `MigrateToDammV2Params`
    - `DammLpTokenParams`
    - `PartnerWithdrawSurplusParams`
    - `CreatorWithdrawSurplusParams`
    - `TransferPoolCreatorParams`
    - `WithdrawMigrationFeeParams`
    - `ClaimPartnerPoolCreationFeeParams`
- **Virtual pool account data now uses the nested `poolState` layout.** Code that directly reads `VirtualPool` fields must migrate from flat fields like `pool.config`, `pool.baseMint`, `pool.quoteReserve`, `pool.sqrtPrice`, and `pool.metrics` to `pool.poolState.config`, `pool.poolState.baseMint`, `pool.poolState.quoteReserve`, `pool.poolState.sqrtPrice`, and `pool.poolState.metrics`.
- **`TokenType.SPL` was renamed to `TokenType.SPLToken`.** The enum value remains `0`, but TypeScript callers must update the enum member name.
- **`TokenUpdateAuthorityOption` was renamed to `TokenAuthorityOption`.** Update imports and references.
- **`TokenConfig.tokenUpdateAuthority` was renamed to `tokenAuthorityOption` for all `buildCurve*` helpers.** The helper still maps this value to the on-chain `tokenUpdateAuthority` config field.
- **`PreCreatePoolParams` was renamed to `CreatePoolBaseParams`.** Update imports and any explicit type annotations.
- **The old no-`tempWSolAcc` trading fee claim types were renamed.**
    - `ClaimTradingFeeParams` -> `ClaimPartnerTradingFeeParams`
    - `ClaimTradingFee2Params` -> `ClaimPartnerTradingFeeToReceiverParams`
    - `ClaimCreatorTradingFee2Params` -> `ClaimCreatorTradingFeeToReceiverParams`
- **The old `claimPartnerTradingFee2` and `claimCreatorTradingFee2` non-transfer-hook behavior moved to `claimPartnerTradingFeeToReceiver` and `claimCreatorTradingFeeToReceiver`.** In `1.5.8`, `claimPartnerTradingFee2` and `claimCreatorTradingFee2` build transfer-hook fee claim instructions and should be used only for transfer-hook pools.
- **`createVaultProgram` was renamed to `createDynamicVaultProgram`.** Update helper imports.
- **`StateService.getDammV1LockEscrow` was removed.** Consumers that need lock escrow data must fetch it through the relevant generated program client.
- **`LockEscrow` now comes from IDL types instead of IDL accounts.** Update assumptions if you were treating it as an Anchor account object.
- **Raw IDL instruction indexes changed.** Code using `DynamicBondingCurve['instructions'][index]` directly must be updated because transfer-hook instructions shifted the generated instruction order.
- **Market cap fee scheduler config now uses `priceMultiple`.** Replace `marketCapFeeSchedulerParams.startingMarketCap` and `marketCapFeeSchedulerParams.endingMarketCap` with `marketCapFeeSchedulerParams.priceMultiple`.

### Fixed

- Fixed state and quote helpers to work with the new nested virtual pool account layout.
- Fixed transfer-hook pool state reads so `getPoolConfig`, `getPool`, fee metrics, fee breakdowns, and curve progress helpers work with both regular and transfer-hook pools.
- Fixed SOL quote handling in transfer-hook fee claim flows by preserving the wrapped SOL post-instructions where needed.

## [1.5.7] - 2026-03-24

### Changed

- Updated `getMigratedPoolMarketCapFeeSchedulerParams` function to use `startingMarketCap` and `endingMarketCap` instead of `sqrtPriceStepBps`

## [1.5.6] - 2026-03-12

### Added

- Added `MigratedCollectFeeMode` enum with `Compounding` (2) support for migrated DAMM v2 pool configuration.
- Added `compoundingFeeBps` support in `MigratedPoolFeeConfig` and propagated it through all `buildCurve*` helpers.

### Changed

- Updated migrated pool fee validation to require `compoundingFeeBps > 0` only when `collectFeeMode = MigratedCollectFeeMode.Compounding`, and `0` otherwise.
- Updated migration flow for DAMM v2 to remove position vesting accounts from `migrateDammV2` remaining accounts.
- Removed `deriveDammV2PositionVestingAccount` PDA helper.

### Fixed

- Fixed `getDynamicFeeParams` function to correctly calculate the dynamic fee parameters based on the max price change bps

## [1.5.5] - 2026-02-25

### Changed

- Fixed `getPoolBaseTokenCurveProgress` function to correctly calculate the progress of the base token curve using `getBaseTokenForSwap` function
- `createConfigAndPoolWithFirstBuy` functions now return `createConfigTx` and `createPoolWithFirstBuyTx` as separate `Transaction` instead of an object containing 3 separate `Transaction`s
- `createPoolWithFirstBuy` functions now return a `Transaction` instead of an object containing the new config transaction and pool transaction
- `createPoolWithPartnerAndCreatorFirstBuy` functions now return a `Transaction` instead of an object containing the new config transaction and pool transaction

## [1.5.4] - 2026-02-24

### Added

- Added `getPoolBaseTokenCurveProgress` function to get the progress of the base token curve

### Changed

- Renamed `getPoolCurveProgress` function to `getPoolQuoteTokenCurveProgress`

## [1.5.3] - 2026-02-15

### Added

- Added `TokenConfig`, `FeeConfig`, `MigrationConfig`, `MigrationFee`, `MigratedPoolFeeConfig`, `MigratedPoolMarketCapFeeSchedulerParams`, `LiquidityDistributionConfig` types for structured parameter grouping
- Added `MigratedPoolFeeResult` type for the return value of `getMigratedPoolFeeParams`
- Added `DEFAULT_MIGRATED_POOL_FEE_PARAMS` constant for default migrated pool fee values
- Added `validateMarketCapFeeSchedulerRequiresPoolFeeBps` validation to ensure `poolFeeBps > 0` when `marketCapFeeSchedulerParams` is configured
- Added comprehensive unit tests for `getMigratedPoolFeeParams` and migration fee option behavior in `buildCurve.test.ts`
- Added test coverage for all migration fee option cases: fixed options (0-5), customizable without market cap scheduler, customizable with market cap scheduler, and DAMM V1 defaults

### Changed

- All `buildCurve*` functions now destructure the unified `MigratedPoolFeeResult` from `getMigratedPoolFeeParams` instead of separately calling `getMigratedPoolMarketCapFeeSchedulerParams`
- Updated `validateMigratedPoolFee` to accept `migratedPoolMarketCapFeeSchedulerParams` and allow non-empty `migratedPoolFee` when market cap fee scheduler is configured with a fixed fee option

### Breaking Changes

- **`BuildCurveBaseParams` restructured** from flat parameters to nested groups: `token: TokenConfig`, `fee: FeeConfig`, `migration: MigrationConfig`, `liquidityDistribution: LiquidityDistributionConfig`, `lockedVesting: LockedVestingParams`, `activationType: ActivationType`. This affects all `buildCurve*` functions: `buildCurve`, `buildCurveWithMarketCap`, `buildCurveWithTwoSegments`, `buildCurveWithMidPrice`, `buildCurveWithLiquidityWeights`, `buildCurveWithCustomSqrtPrices`.

## [1.5.2] - 2026-01-27

### Added

- Added `getMigratedPoolMarketCapFeeSchedulerParams` helper function to craft `MigratedPoolMarketCapFeeSchedulerParams` object
- Added `decodePodAlignedFeeMarketCapScheduler` helper function to decode `PodAlignedFeeMarketCapScheduler` object from config account data
- Added `validateMigratedPoolBaseFeeMode` and `validateDynamicFeeParams` validation functions for config creation
- Added `getMinBaseFeeNumerator` into `BaseFeeHandler` class
- Added if `poolConfigState.enableFirstSwapWithMinFee` is true, then the `swap` and `swap2` functions will contain `SYSVAR_INSTRUCTIONS_PUBKEY` in remaining accounts

### Changed

- Bumped DAMM v2 IDL to v0.1.7

### Breaking Changes

- Added `migratedPoolBaseFeeMode`, `migratedPoolMarketCapFeeSchedulerParams` and `enableFirstSwapWithMinFee` parameters to `buildCurve`, `buildCurveWithMarketCap`, `buildCurveWithTwoSegments`, `buildCurveWithLiquidityWeights`, `buildCurveWithMidPrice`, `buildCurveWithCustomSqrtPrices` functions
- Added `eligibleForFirstSwapWithMinFee` parameter to `swapQuote`, `swapQuote2` functions when quoting for first swap with minimum fee

## [1.5.1] - 2026-01-17

### Fixed

- Fixed `calculateBaseToQuoteFromAmountIn` function to cap the sqrt price when the input amount is greater than the available liquidity

## [1.5.0] - 2025-01-09

### Added

- Added `firstPositionVestingAddress` and `secondPositionVestingAddress` into `remainingAccounts` in `migrateDammV2` function
- Added `claimPartnerPoolCreationFee` function
- Added validation checks for createConfig
- Added optional `partnerLiquidityVestingInfoParams` and `creatorLiquidityVestingInfoParams` parameters to all `buildCurve` functions
- Added `getLiquidityVestingInfoParams` helper function to craft `LiquidityVestingInfoParameters` object
- Added tests for `createConfig` validation, `createPool`, `swap` and `swap2`

### Changed

- `partnerLpPercentage` and `creatorLpPercentage` has been renamed to `partnerLiquidityPercentage` and `creatorLiquidityPercentage` respectively
- `partnerLockedLpPercentage` and `creatorLockedLpPercentage` has been renamed to `partnerPermanentLockedLiquidityPercentage` and `creatorPermanentLockedLiquidityPercentage` respectively
- Renamed `BASIS_POINT_MAX` to `MAX_BASIS_POINT`

## [1.4.10] - 2025-01-03

### Added

- Added `buildCurveWithCustomSqrtPrices` function to build a curve with custom sqrt price points and optional liquidity weights

## [1.4.9] - 2025-11-29

### Added

- Added `buildCurveWithMidPrice` function to build a custom constant product curve with a mid price option.
- Added `getCurveBreakdown` helper function

## [1.4.8] - 2025-11-23

### Changed

- Moved `getCurrentPoint` in `if` statement to reduce unnecessary RPC calls

## [1.4.7] - 2025-11-23

### Added

- Added an `if` statement to check if the `baseFeeMode` is `RateLimiter` in `swap` and `swap2` endpoints

## [1.4.6] - 2025-10-28

### Added

- Added validation checks for migration fee percentages

### Deprecated

- Endpoint `createDammV2MigrationMetadata` is deprecated as it is no longer needed when migrating a DAMM v2 pool.

### Changed

- Minimum base fee increased from 1bp (0.01%) to 25 bps (0.25%). Affected endpoints: `createConfig`, `createPool`, `createConfigAndPool`, `createConfigAndPoolWithFirstBuy`, `createPoolWithFirstBuy`, `createPoolWithPartnerAndCreatorFirstBuy`
- Migration fee increased from 50% to 99%.

## [1.4.5] - 2025-10-11

### Changed

- Fixed `validateFeeScheduler` function to correctly validate the fee scheduler parameters
- Fixed `getMinBaseFeeNumerator` function to correctly calculate the min base fee numerator

## [1.4.4] - 2025-09-24

### Changed

- Bumped DAMM v2 IDL

## [1.4.3] - 2025-09-19

### Changed

- Fixed `getPoolFeeBreakdown` function to correctly calculate the fee breakdown for a token pool

## [1.4.2] - 2025-09-19

### Added

- `getPoolFeeBreakdown` function to get the fee breakdown for a token pool

## [1.4.1] - 2025-09-15

### Changed

- Removed `feePayer` parameter from `creatorWithdrawMigrationFee` and `partnerWithdrawMigrationFee` functions ++ Fixed functions

## [1.4.0] - 2025-09-09

### Changed

- Fixed `calculateFeeSchedulerEndingBaseFeeBps` function to correctly calculate the ending base fee when `numberOfPeriod` or `periodFrequency` is 0

## [1.3.9] - 2025-09-05

### Changed

- Remove console.log in `getDeltaAmountQuoteUnsigned` and `getDeltaAmountQuoteUnsigned256` functions

## [1.3.8] - 2025-09-03

### Changed

- Remove `U64_MAX` check in `getDeltaAmountQuoteUnsigned` and `getDeltaAmountQuoteUnsigned256` functions

## [1.3.7] - 2025-08-14

### Added

- `swap2` function with `swapMode` parameter
- `swapQuote2` function with `swapMode` parameter
- `prepareSwapAmountParam` helper function
- `getCurrentPoint` helper function

### Changed

- `swapQuote` function now returns `SwapResult` instead of `QuoteResult`
- `getAccountData` function now requires a `commitment` parameter
- Deprecated `swapQuoteExactIn` function
- Deprecated `swapQuoteExactOut` function

## [1.3.6] - 2025-08-08

### Changed

- `withdrawLeftover` function fully permissionless and only `payer` needs to sign.

## [1.3.5] - 2025-07-31

### Added

- Added `MigrationFeeOption === 6` to `MigrationFeeOption` enum for customizable graduated pool fee. Only available for DAMM V2.
- Added new address in `DAMM_V2_MIGRATION_FEE_ADDRESS` fee address array for `MigrationFeeOption === 6`
- Validation checks for `migratedPoolFee` parameter

### Changed

- `buildCurve`, `buildCurveWithMarketCap`, `buildCurveWithTwoSegments`, `buildCurveWithLiquidityWeights` functions now have an optional `migrationFeeOption` parameter

## [1.3.4] - 2025-07-28

### Added

- Added `getDammV1MigrationMetadata` to get DAMM v1 migration states

## [1.3.3] - 2025-07-22

### Changed

- Added compulsory `receiver` parameter for `partner` and `creator` first buy in `createPoolWithPartnerAndCreatorFirstBuy` function
- Added optional `receiver` parameter to `createPoolWithFirstBuy` and `createConfigAndPoolWithFirstBuy` functions

## [1.3.2] - 2025-07-22

### Changed

- Fixed precision issue in `getPoolCurveProgress` function

## [1.3.1] - 2025-07-02

### Added

- `swapQuoteExactOut` function

## [1.3.0] - 2025-07-01

### Added

- Added optional `payer` parameter to `swap` function
- Added `createPoolWithPartnerAndCreatorFirstBuy` function

### Changed

- `createConfigAndPoolWithFirstBuy` and `createPoolWithFirstBuy` function now accepts a `buyer` parameter
- `createPoolWithFirstBuy` function now returns a `Transaction[]` containing `createPoolTx` and a `swapBuyTx` instead of a single `Transaction`

## [1.2.9] - 2025-06-26

### Added

- `TokenUpdateAuthorityOption` enum to have more options for token update authority:
    - CreatorUpdateAuthority (0)
    - Immutable (1)
    - PartnerUpdateAuthority (2)
    - CreatorUpdateAndMintAuthority (3)
    - PartnerUpdateAndMintAuthority (4)

### Changed

- Changed `CollectFeeMode` enums from `OnlyQuote` and `Both` to `QuoteToken` and `OutputToken`

## [1.2.8] - 2025-06-24

### Added

- `getQuoteReserveFromNextSqrtPrice` helper function

## [1.2.7] - 2025-06-19

### Changed

- Fixed `buildCurve` function to correctly calculate with precision for the `migrationBaseSupply`

## [1.2.6] - 2025-06-13

### Changed

- Fixed `getPercentageSupplyOnMigration` function to correctly calculate the percentage of supply on migration

## [1.2.5] - 2025-06-12

### Changed

- Removed `getDammV1MigrationMetadata` and `getDammV2MigrationMetadata` functions

## [1.2.4] - 2025-06-12

### Added

- Support for Rate Limiter mode in base fee configuration
    - Allows partners to configure an alternative base fee mode that increases fee slope based on quote amount
    - Only available when collect fee mode is in quote token only and for buy operations
    - Prevents multiple swap instructions (or CPI) to the same pool in a single transaction

### Breaking Changes

- Maximum `cliff_fee_numerator` increased from 50% (5000 bps / 500_000_000) to 99% (9900 bps / 990_000_000)
- `swap` instruction now requires `instruction_sysvar_account` in remaining_accounts when `is_rate_limiter_applied` is true
- `swap_quote` function updated to handle rate limiter math calculations and 99% max fee
- Base fee parameter structure updated:
    - Renamed `fee_scheduler_mode` to `base_fee_mode`
    - Updated parameter structure:
    - New base fee modes:
        - 0 = Fee Scheduler - Linear
        - 1 = Fee Scheduler - Exponential
        - 2 = Rate Limiter
- `buildCurve`, `buildCurveWithMarketCap`, `buildCurveWithTwoSegments`, `buildCurveWithLiquidityWeights` functions now require `baseFeeParams` parameter that can be either configured with `feeSchedulerParam` or `rateLimiterParam`

### Changed

- Updated base fee parameter structure to support both fee scheduler and rate limiter modes
- Enhanced fee calculation logic to accommodate rate limiter functionality

## [1.2.3] - 2025-06-07

### Added

- `swapQuoteExactIn` function

## [1.2.2] - 2025-06-02

### Added

- `claimCreatorTradingFee2` function (without `tempWSolAcc` parameter)
- `claimPartnerTradingFee2` function (without `tempWSolAcc` parameter)

## [1.2.1] - 2025-06-02

### Changed

- Fixed `buildCurveWithMarketCap` function to correctly calculate the `migrationQuoteThreshold`
- Fixed `validateConfigParameters` function to calculate `migrationBaseAmount` correctly

## [1.2.0] - 2025-05-31

### Changed

- `withdrawMigrationFee` function for partner and creator is now called `partnerWithdrawMigrationFee` and `creatorWithdrawMigrationFee`
- `createConfigAndPoolWithFirstBuy` function now returns an object containing the new config transaction, new pool transaction, and first buy transaction

## [1.1.9] - 2025-05-30

### Added

- `transferPoolCreator` function for creator
- `withdrawMigrationFee` function for creator
- `withdrawMigrationFee` function for partner

### Changed

- Removed `buildCurveWithCreatorFirstBuy` function

### Breaking Changes

- `createConfig`'s `ConfigParameters` include `migrationFee` and `tokenUpdateAuthority` configurations.
- All `buildCurve` functions now require `migrationFee` and `tokenUpdateAuthority` configurations.

## [1.1.8] - 2025-05-28

### Added

- `createConfigAndPoolWithFirstBuy` function
- `getTokenType` helper function
- `prepareTokenAccountTx` helper function
- `cleanUpTokenAccountTx` helper function

## [1.1.7] - 2025-05-27

### Changed

- Fixed `buildCurveWithTwoSegments` function to correctly calculate the midSqrtPrice
- Fixed precision error of `buildCurveWithMarketCap` function
- Changed `periodFrequency` calculation in `getLockedVestingParams` function

## [1.1.6] - 2025-05-23

### Added

- `getPoolByBaseMint` function
- `buildCurveWithCreatorFirstBuy` function
- `buildCurveWithTwoSegments` function
- `getLockedVestingParams` function
- `getBaseFeeParams` function
- `DAMM_V1_MIGRATION_FEE_ADDRESS` and `DAMM_V2_MIGRATION_FEE_ADDRESS` fee address array
- `getPriceFromSqrtPrice` function

### Changed

- Optimised `getPoolsQuoteFeesByConfig` and `getPoolsBaseFeesByConfig` functions
- Fixed `getDammV1MigrationMetadata` and `getDammV2MigrationMetadata` functions to derive the metadata address from the pool address
- Removed `buildCurveAndCreateConfig`, `buildCurveAndCreateConfigByMarketCap` and `buildCurveGraphAndCreateConfig` functions
- Added `tempWSolAcc` parameter to `claimPartnerTradingFee` and `claimCreatorTradingFee` functions
- Removed `getTokenDecimal` state function

### Breaking Changes

- Curve building functions are now split into two steps:
    1. Use helper functions to build curve config:
    - `buildCurve`
    - `buildCurveWithMarketCap`
    - `buildCurveWithTwoSegments`
    - `buildCurveWithLiquidityWeights`
    - `buildCurveWithCreatorFirstBuy`
    2. Call `createConfig` with the built config
- Added required `tempWSolAcc` parameter to fee claiming functions when receiver !== creator || feeClaimer

## [1.1.5] - 2025-05-23

### Added

- `createConfigAndPool` function

### Changed

- `docs.md` updated with the correct createPool format
- `CHANGELOG.md` switched to DES format

## [1.1.4] - 2025-05-09

### Added

- New function: `buildCurveGraphAndCreateConfig`
- Added `leftover` parameter to curve building functions

### Changed

- Updated fee claiming functions to support custom receivers

### Breaking Changes

- `buildCurveAndCreateConfig` and `buildCurveAndCreateConfigByMarketCap` now require `leftover` parameter
- `buildCurveGraphAndCreateConfig` uses `liquidityWeights[]` instead of `kFactor`
- Added receiver option in `claimPartnerTradingFee` and `claimCreatorTradingFee`

## [1.1.3] - 2025-05-07

### Changed

- Updated `buildCurveGraphAndCreateConfig` to use `liquidityWeights[]` instead of `kFactor`
- Modified dynamic fee calculation to be 20% of minimum base fee
- Changed `createPoolAndBuy` buyer from `payer` to `poolCreator`

### Added

- Payer option to `claimCreatorTradingFee` and `claimPartnerTradingFee` functions

## [1.1.2] - 2025-04-30

### Added

- New fee options: 4% and 6% graduation fees
- New functions:
    - `creatorWithdrawSurplus`
    - `claimCreatorTradingFee`
    - `createPoolAndBuy`
- New getter functions
- SDK modularization and RPC call optimization

### Changed

- Updated service and getter function calling patterns

### Breaking Changes

- Added required `creatorTradingFeePercentage` parameter to:
    - `createConfig`
    - `buildCurveAndCreateConfig`
    - `buildCurveAndCreateConfigByMarketCap`
- Updated function namespaces:
    - `client.partners` → `client.partner`
    - `client.migrations` → `client.migration`
    - `client.creators` → `client.creator`
    - `client.pools` → `client.pool`
    - `client.getProgram()` → `client.state`
- New pool address derivation functions:
    1. `deriveDbcPoolAddress`
    2. `deriveDammV1PoolAddress`
    3. `deriveDammV2PoolAddress`
