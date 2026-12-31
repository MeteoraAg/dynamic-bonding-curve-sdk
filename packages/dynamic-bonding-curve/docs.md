# Dynamic Bonding Curve SDK: Function Documentation

## Table of Contents

- [Client](#client)
    - [DynamicBondingCurveClient](#dynamicbondingcurveclient)
    - [Sending a Transaction](#sending-a-transaction)
    - [Generated Client](#generated-client)

- [Partner Functions](#partner-functions)
    - [createConfig](#createconfig)
    - [createConfig2](#createconfig2)
    - [createConfigWithTransferHook](#createconfigwithtransferhook)
    - [createConfigAndPool](#createconfigandpool)
    - [createConfigAndPoolWithTransferHook](#createconfigandpoolwithtransferhook)
    - [createConfigAndPoolWithFirstBuy](#createconfigandpoolwithfirstbuy)
    - [createConfigAndPoolWithFirstBuyWithTransferHook](#createconfigandpoolwithfirstbuywithtransferhook)
    - [createPartnerMetadata](#createpartnermetadata)
    - [claimPartnerTradingFee](#claimpartnertradingfee)
    - [claimPartnerTradingFeeToReceiver](#claimpartnertradingfeetoreceiver)
    - [claimPartnerTradingFee2](#claimpartnertradingfee2)
    - [partnerWithdrawSurplus](#partnerwithdrawsurplus)
    - [partnerWithdrawMigrationFee](#partnerwithdrawmigrationfee)
    - [claimPartnerPoolCreationFee](#claimpartnerpoolcreationfee)

- [Build Curve Functions](#build-curve-functions)
    - [buildCurve](#buildcurve)
    - [buildCurveWithMarketCap](#buildcurvewithmarketcap)
    - [buildCurveWithTwoSegments](#buildcurvewithtwosegments)
    - [buildCurveWithMidPrice](#buildcurvewithmidprice)
    - [buildCurveWithLiquidityWeights](#buildcurvewithliquidityweights)
    - [buildCurveWithCustomSqrtPrices](#buildcurvewithcustomsqrtprices)

- [Pool Functions](#pool-functions)
    - [swap](#swap)
    - [swapQuote](#swapquote)
    - [swap2](#swap2)
    - [swap2WithTransferHook](#swap2withtransferhook)
    - [swapQuote2](#swapquote2)
    - [getQuoteFromInputAmount](#getquotefrominputamount)
    - [getQuoteFromOutputAmount](#getquotefromoutputamount)

- [Migration Functions](#migration-functions)
    - [createLocker](#createlocker)
    - [withdrawLeftover](#withdrawleftover)
    - [createDammV1MigrationMetadata](#createdammv1migrationmetadata)
    - [migrateToDammV1](#migratetodammv1)
    - [lockDammV1LpToken](#lockdammv1lptoken)
    - [claimDammV1LpToken](#claimdammv1lptoken)
    - [migrateToDammV2](#migratetodammv2)

- [Creator Functions](#creator-functions)
    - [createPool](#createpool)
    - [createPoolWithTransferHook](#createpoolwithtransferhook)
    - [createPoolWithFirstBuy](#createpoolwithfirstbuy)
    - [createPoolWithFirstBuyWithTransferHook](#createpoolwithfirstbuywithtransferhook)
    - [createPoolWithPartnerAndCreatorFirstBuy](#createpoolwithpartnerandcreatorfirstbuy)
    - [createPoolWithPartnerAndCreatorFirstBuyWithTransferHook](#createpoolwithpartnerandcreatorfirstbuywithtransferhook)
    - [createPoolMetadata](#createpoolmetadata)
    - [claimCreatorTradingFee](#claimcreatortradingfee)
    - [claimCreatorTradingFeeToReceiver](#claimcreatortradingfeetoreceiver)
    - [claimCreatorTradingFee2](#claimcreatortradingfee2)
    - [creatorWithdrawSurplus](#creatorwithdrawsurplus)
    - [creatorWithdrawMigrationFee](#creatorwithdrawmigrationfee)
    - [transferPoolCreator](#transferpoolcreator)

- [State Functions](#state-functions)
    - [getPoolConfig](#getpoolconfig)
    - [getPoolConfigs](#getpoolconfigs)
    - [getPoolConfigsByOwner](#getpoolconfigsbyowner)
    - [getPool](#getpool)
    - [getPools](#getpools)
    - [getPoolsByConfig](#getpoolsbyconfig)
    - [getPoolsByCreator](#getpoolsbycreator)
    - [getPoolByBaseMint](#getpoolbybasemint)
    - [getPoolMigrationQuoteThreshold](#getpoolmigrationquotethreshold)
    - [getPoolQuoteTokenCurveProgress](#getpoolquotetokencurveprogress)
    - [getPoolBaseTokenCurveProgress](#getpoolbasetokencurveprogress)
    - [getPoolMetadata](#getpoolmetadata)
    - [getPartnerMetadata](#getpartnermetadata)
    - [getDammV1MigrationMetadata](#getdammv1migrationmetadata)
    - [getTokenBadge](#gettokenbadge)
    - [isTransferHookConfig](#istransferhookconfig)
    - [isTransferHookPool](#istransferhookpool)
    - [getConfigWithTransferHook](#getconfigwithtransferhook)
    - [getPoolFeeMetrics](#getpoolfeemetrics)
    - [getPoolFeeBreakdown](#getpoolfeebreakdown)
    - [getPoolsFeesByConfig](#getpoolsfeesbyconfig)
    - [getPoolsFeesByCreator](#getpoolsfeesbycreator)
    - [getPoolConfigWithKind](#getpoolconfigwithkind)
    - [getPoolWithKind](#getpoolwithkind)
    - [getPoolSurplus](#getpoolsurplus)

- [Helper Functions](#helper-functions)
    - [deriveDbcPoolAddress](#derivedbcpooladdress)
    - [deriveDammV1PoolAddress](#derivedammv1pooladdress)
    - [deriveDammV2PoolAddress](#derivedammv2pooladdress)
    - [deriveDbcTokenVaultAddress](#derivedbctokenvaultaddress)
    - [deriveTokenBadgeAddress](#derivetokenbadgeaddress)
    - [getCurrentPoint](#getcurrentpoint)
    - [prepareSwapAmountParam](#prepareswapamountparam)
    - [deriveBaseKeyForLocker](#derivebasekeyforlocker)
    - [deriveDammV1MigrationMetadataAddress](#derivedammv1migrationmetadataaddress)
    - [deriveDbcEventAuthority](#derivedbceventauthority)
    - [deriveDbcPoolAuthority](#derivedbcpoolauthority)
    - [deriveDbcPoolMetadata](#derivedbcpoolmetadata)
    - [deriveLockerEscrowAddress](#derivelockerescrowaddress)
    - [derivePartnerMetadata](#derivepartnermetadata)
    - [getTokenBadgeRemainingAccounts](#gettokenbadgeremainingaccounts)
    - [createSqrtPrices](#createsqrtprices)
    - [getBaseTokenForSwap](#getbasetokenforswap)
    - [getPriceFromSqrtPrice](#getpricefromsqrtprice)
    - [getSqrtPriceFromMarketCap](#getsqrtpricefrommarketcap)
    - [getSqrtPriceFromPrice](#getsqrtpricefromprice)
    - [rateLimiterApplied](#ratelimiterapplied)
    - [getSwapQuoteTransferFees](#getswapquotetransferfees)
    - [getTokenProgram](#gettokenprogram)
    - [getTokenType](#gettokentype)
    - [bpsToFeeNumerator](#bpstofeenumerator)
    - [convertToLamports](#converttolamports)
    - [feeNumeratorToBps](#feenumeratortobps)
    - [fromDecimalToBigInt](#fromdecimaltobigint)

- [Calculation Functions](#calculation-functions)
    - [getFeeSchedulerParams](#getfeeschedulerparams)
    - [getRateLimiterParams](#getratelimiterparams)
    - [getDynamicFeeParams](#getdynamicfeeparams)
    - [getLockedVestingParams](#getlockedvestingparams)
    - [getQuoteReserveFromNextSqrtPrice](#getquotereservefromnextsqrtprice)
    - [calculateFeeSchedulerEndingBaseFeeBps](#calculatefeeschedulerendingbasefeebps)
    - [getBaseFeeParams](#getbasefeeparams)
    - [getMigratedPoolFeeParams](#getmigratedpoolfeeparams)
    - [getMigratedPoolMarketCapFeeSchedulerParams](#getmigratedpoolmarketcapfeeschedulerparams)
    - [getStartingBaseFeeBpsFromBaseFeeParams](#getstartingbasefeebpsfrombasefeeparams)
    - [getCurveBreakdown](#getcurvebreakdown)
    - [getMigrationBaseToken](#getmigrationbasetoken)
    - [getMigrationQuoteAmountFromThreshold](#getmigrationquoteamountfromthreshold)
    - [getMigrationThresholdPrice](#getmigrationthresholdprice)
    - [getPercentageSupplyOnMigration](#getpercentagesupplyonmigration)
    - [getTransferFeeMigrationPositionSplit](#gettransferfeemigrationpositionsplit)
    - [getProtocolMigrationFee](#getprotocolmigrationfee)
    - [getSwapAmountWithBuffer](#getswapamountwithbuffer)
    - [getTokenomics](#gettokenomics)
    - [getTotalSupplyFromCurve](#gettotalsupplyfromcurve)
    - [calculateLockedLiquidityBpsAtTime](#calculatelockedliquiditybpsattime)
    - [getLiquidityVestingInfoParams](#getliquidityvestinginfoparams)
    - [getTotalVestingAmount](#gettotalvestingamount)
    - [getVestingLockedLiquidityBpsAtNSeconds](#getvestinglockedliquiditybpsatnseconds)
    - [getSurplusBreakdown](#getsurplusbreakdown)

- [Quote Functions](#quote-functions)
    - [calculateTransferFeeExcludedAmount](#calculatetransferfeeexcludedamount)
    - [calculateTransferFeeIncludedAmount](#calculatetransferfeeincludedamount)
    - [isZeroTransferFee](#iszerotransferfee)
    - [resolveSwapTransferFees](#resolveswaptransferfees)

- [Validation Functions](#validation-functions)
    - [validateCompoundingFeeBps](#validatecompoundingfeebps)
    - [validateConfigParameters](#validateconfigparameters)
    - [validateMigratedPoolFee](#validatemigratedpoolfee)
    - [validateTransferFeeParameters](#validatetransferfeeparameters)

- [Math Functions](#math-functions)
    - [calculateBaseToQuoteFromAmountIn](#calculatebasetoquotefromamountin)
    - [calculateBaseToQuoteFromAmountOut](#calculatebasetoquotefromamountout)
    - [calculateQuoteToBaseFromAmountIn](#calculatequotetobasefromamountin)
    - [calculateQuoteToBaseFromAmountOut](#calculatequotetobasefromamountout)
    - [getSwapResult](#getswapresult)
    - [getSwapResultFromExactInput](#getswapresultfromexactinput)
    - [getSwapResultFromExactOutput](#getswapresultfromexactoutput)
    - [getSwapResultFromPartialInput](#getswapresultfrompartialinput)
    - [getInitialLiquidityFromDeltaQuote](#getinitialliquidityfromdeltaquote)
    - [getInitialLiquidityFromDeltaBase](#getinitialliquidityfromdeltabase)
    - [getDeltaAmountBaseUnsigned](#getdeltaamountbaseunsigned)
    - [getDeltaAmountBaseUnsigned256](#getdeltaamountbaseunsigned256)
    - [getDeltaAmountQuoteUnsigned](#getdeltaamountquoteunsigned)
    - [getDeltaAmountQuoteUnsigned256](#getdeltaamountquoteunsigned256)
    - [getNextSqrtPriceFromInput](#getnextsqrtpricefrominput)
    - [getNextSqrtPriceFromOutput](#getnextsqrtpricefromoutput)
    - [getNextSqrtPriceFromQuoteAmountOutRoundingDown](#getnextsqrtpricefromquoteamountoutroundingdown)
    - [getNextSqrtPriceFromBaseAmountOutRoundingUp](#getnextsqrtpricefrombaseamountoutroundingup)
    - [getNextSqrtPriceFromBaseAmountInRoundingUp](#getnextsqrtpricefrombaseamountinroundingup)
    - [getNextSqrtPriceFromQuoteAmountInRoundingDown](#getnextsqrtpricefromquoteamountinroundingdown)
    - [getFeeMode](#getfeemode)
    - [getMinBaseFeeNumerator](#getminbasefeenumerator)
    - [getTotalFeeNumeratorFromIncludedFeeAmount](#gettotalfeenumeratorfromincludedfeeamount)
    - [getTotalFeeNumeratorFromExcludedFeeAmount](#gettotalfeenumeratorfromexcludedfeeamount)
    - [getTotalFeeNumerator](#gettotalfeenumerator)
    - [getFeeOnAmount](#getfeeonamount)
    - [splitFees](#splitfees)
    - [getExcludedFeeAmount](#getexcludedfeeamount)
    - [getIncludedFeeAmount](#getincludedfeeamount)
    - [pow](#pow)
    - [mulDiv](#muldiv)
    - [toNumerator](#tonumerator)
    - [sqrt](#sqrt)
    - [isZeroTransferFee](#iszerotransferfee)
    - [getBaseTransferFee](#getbasetransferfee)
    - [getEpochTransferFee](#getepochtransferfee)
    - [resolveSwapTransferFees](#resolveswaptransferfees)
    - [calculateTransferFeeExcludedAmount](#calculatetransferfeeexcludedamount)
    - [calculateTransferFeeIncludedAmount](#calculatetransferfeeincludedamount)
    - [getBaseFeeHandler](#getbasefeehandler)
    - [isDynamicFeeEnabled](#isdynamicfeeenabled)
    - [getVariableFeeNumerator](#getvariablefeenumerator)
    - [getFeeSchedulerMinBaseFeeNumerator](#getfeeschedulerminbasefeenumerator)
    - [getBaseFeeNumeratorByPeriod](#getbasefeenumeratorbyperiod)
    - [getFeeNumeratorOnLinearFeeScheduler](#getfeenumeratoronlinearfeescheduler)
    - [getFeeNumeratorOnExponentialFeeScheduler](#getfeenumeratoronexponentialfeescheduler)
    - [getBaseFeeNumerator](#getbasefeenumerator)
    - [isRateLimiterApplied](#isratelimiterapplied)
    - [isZeroRateLimiter](#iszeroratelimiter)
    - [isNonZeroRateLimiter](#isnonzeroratelimiter)
    - [getMaxIndex](#getmaxindex)
    - [getCheckedAmounts](#getcheckedamounts)
    - [getFeeNumeratorFromExcludedAmount](#getfeenumeratorfromexcludedamount)
    - [getRateLimiterExcludedFeeAmount](#getratelimiterexcludedfeeamount)
    - [getMaxOutAmountWithMinBaseFee](#getmaxoutamountwithminbasefee)
    - [liveCurve](#livecurve)
    - [getFeeNumeratorFromIncludedAmount](#getfeenumeratorfromincludedamount)

## Client

### DynamicBondingCurveClient

Entry point. Holds the RPC and one service per area.

**Function**

```typescript
new DynamicBondingCurveClient(rpc)
```

**Parameters**

```typescript
rpc: DbcRpc // A Kit RPC with getAccountInfo, getBlockTime, getEpochInfo, getMinimumBalanceForRentExemption, getMultipleAccounts, getProgramAccounts and getSlot, such as createSolanaRpc(url)
```

**Returns**

```typescript
class DynamicBondingCurveClient {
    rpc: DbcRpc
    pool: PoolService // Pool Functions
    partner: PartnerService // Partner Functions
    creator: CreatorService // Creator Functions
    migration: MigrationService // Migration Functions
    state: StateService // State Functions
}
```

**Example**

```typescript
import { createSolanaRpc } from '@solana/kit'
import { DynamicBondingCurveClient } from '@meteora-ag/dynamic-bonding-curve-sdk'

const rpc = createSolanaRpc('https://api.mainnet-beta.solana.com')
const client = new DynamicBondingCurveClient(rpc)
```

**Notes**

- Builders return `{ instructions }`, or an object with the instructions of each transaction, as their Returns say. `instructions` are the Kit instructions of one transaction, in order, without a fee payer or a lifetime; see [Sending a Transaction](#sending-a-transaction).
- A builder parameter is a `TransactionSigner` when its account signs and an `Address` otherwise. The signers are attached to the instructions, so `signTransactionMessageWithSigners` signs with each of them. For a key that signs somewhere else, pass `createNoopSigner(address)`.
- Token accounts are not parameters. A builder uses the associated token accounts of the wallets it names and creates the missing ones, funded by its `payer`, or by its signer when it takes no `payer`. For native SOL, a swap or a first buy wraps the amount being paid from the owner's lamports. A swap, a first buy or a withdrawal of the surplus or the migration fee closes the owner's wrapped SOL account at the end, so the owner signs. A fee claim sends native SOL to `receiver` as SOL through a temporary account derived from the claimer. A swap sends a SOL output to a `receiver` other than the owner the same way, through a temporary account derived from the owner.
- Reads use the default commitment of `rpc`, which is `confirmed` for `createSolanaRpc`.

---

### Sending a Transaction

The SDK builds instructions and leaves the transaction to the caller. This helper puts them in a transaction message, signs with the fee payer and with every signer the instructions carry, and sends it. The examples in this document use it as `send`, as in `await send(instructions, payer)` with the `instructions` of a builder such as `client.pool.swap2`.

```typescript
import {
    appendTransactionMessageInstructions,
    assertIsTransactionWithBlockhashLifetime,
    createSolanaRpcSubscriptions,
    createTransactionMessage,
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

The transaction version is the caller's choice: the builders return the same instructions for every version, and the helper above sends them as version 0. A version 1 transaction has no default limits. Its compute unit limit and its loaded accounts data size limit are zero until the message sets them, and it fails with `MaxLoadedAccountsDataSizeExceeded` when they are left out. This variant of the helper takes both from a simulation. It uses the imports and `sendAndConfirm` of the helper above.

```typescript
import {
    estimateResourceLimitsFactory,
    setTransactionMessageComputeUnitLimit,
    setTransactionMessageLoadedAccountsDataSizeLimit,
} from '@solana/kit'

const estimateResourceLimits = estimateResourceLimitsFactory({ rpc })

async function send(instructions: Instruction[], feePayer: TransactionSigner) {
    const { value: latestBlockhash } = await rpc.getLatestBlockhash().send()
    const message = pipe(
        createTransactionMessage({ version: 1 }),
        (m) => setTransactionMessageFeePayerSigner(feePayer, m),
        (m) => setTransactionMessageLifetimeUsingBlockhash(latestBlockhash, m),
        (m) => appendTransactionMessageInstructions(instructions, m)
    )
    const { computeUnitLimit, loadedAccountsDataSizeLimit } =
        await estimateResourceLimits(message)
    const transaction = await signTransactionMessageWithSigners(
        pipe(
            message,
            (m) =>
                setTransactionMessageComputeUnitLimit(
                    Math.min(Math.ceil(computeUnitLimit * 1.2), 1_400_000),
                    m
                ),
            (m) =>
                setTransactionMessageLoadedAccountsDataSizeLimit(
                    Math.ceil(loadedAccountsDataSizeLimit / 32_768) * 32_768,
                    m
                )
        )
    )
    assertIsTransactionWithBlockhashLifetime(transaction)
    await sendAndConfirm(transaction, { commitment: 'confirmed' })
}
```

**Notes**

- Any signer can be the fee payer. It need not be a signer of the instructions.
- The builders add no compute budget instructions.
- The version 1 helper sets the compute unit limit 20% over what the simulation used, up to the maximum of 1,400,000, because an instruction such as a swap can cost more by the time it lands. It rounds the loaded accounts data size up to the next 32 KiB, which leaves room for an account that is created or grows after the simulation.
- On version 1 the limits and the priority fee are fields of the message, and compute budget instructions do nothing. The priority fee is a total in lamports, set with `setTransactionMessagePriorityFeeLamports`. On version 0 it is a price per compute unit, set with `setTransactionMessageComputeUnitPrice`.
- A version 1 transaction holds up to 4,096 bytes and 64 accounts, and cannot use address lookup tables.
- A wallet that does not support version 1 rejects the signing request. `getTransaction` returns a version 1 transaction only when `maxSupportedTransactionVersion` is `1`.
- `withdrawLeftover` marks the config's leftover receiver as a signer when the withdrawal charges a transfer fee. Pass its signer as `leftoverReceiver`, or attach it with `addSignersToTransactionMessage` before signing.

---

### Generated Client

The SDK exports a client generated from the IDL with [Codama](https://github.com/codama-idl/codama). It covers every instruction, account and event of the program, including what the services do not wrap.

| Export                                                                                                               | For each    | Example                                                        |
| -------------------------------------------------------------------------------------------------------------------- | ----------- | -------------------------------------------------------------- |
| `get<Name>Instruction(input, config?)`                                                                               | Instruction | `getTransferPoolCreatorInstruction`                            |
| `parse<Name>Instruction(instruction)`                                                                                | Instruction | `parseSwap2Instruction`                                        |
| `fetch<Name>`, `fetchMaybe<Name>`, `fetchAll<Name>`, `fetchAllMaybe<Name>`                                           | Account     | `fetchAllVirtualPool(rpc, addresses)`                          |
| `decode<Name>`, `get<Name>Decoder()`, `get<Name>Size()`, `<NAME>_DISCRIMINATOR`                                      | Account     | `decodeVirtualPool(encodedAccount)`                            |
| `get<Name>EventDecoder()`, `<NAME>_EVENT_DISCRIMINATOR`                                                              | Event       | `getEvtSwap2EventDecoder()`                                    |
| `DYNAMIC_BONDING_CURVE_ERROR__<NAME>`, `getDynamicBondingCurveErrorMessage(code)`, `isDynamicBondingCurveError(...)` | Error       | `DYNAMIC_BONDING_CURVE_ERROR__EXCEEDED_SLIPPAGE`               |
| `identifyDynamicBondingCurveInstruction`, `identifyDynamicBondingCurveAccount`, `identifyDynamicBondingCurveEvent`   | Program     | `identifyDynamicBondingCurveInstruction(instruction)`          |
| `dynamicBondingCurveProgram()`                                                                                       | Program     | A plugin for a Kit client built with `createClient().use(...)` |

**Example**

```typescript
const instruction = getTransferPoolCreatorInstruction({
    virtualPool: pool,
    config,
    creator,
    newCreator,
    eventAuthority: await deriveDbcEventAuthority(),
    program: DYNAMIC_BONDING_CURVE_PROGRAM_ID,
})

const pools = await fetchAllVirtualPool(rpc, [poolA, poolB])

if (
    identifyDynamicBondingCurveInstruction(instruction) ===
    DynamicBondingCurveInstruction.TransferPoolCreator
) {
    const { accounts, data } = parseTransferPoolCreatorInstruction(instruction)
}
```

**Notes**

- An instruction builder is synchronous and reads nothing, so it takes every account. `eventAuthority` is `deriveDbcEventAuthority()` and `program` is the program address.
- `poolAuthority` defaults to the pool authority of the program.
- Remaining accounts are not part of an input. Append them to the instruction's `accounts`.
- An option inside a parameter struct takes `null` for none in the services and a Kit `Option` or `null` in the generated builders.
- The generated `fetch` and `decode` functions do not check the account's owner or its discriminator. `VirtualPool` and `TransferHookPool` share a layout, so either decodes as the other; `client.state.getPoolWithKind` checks the discriminator and tells them apart.
- `fetchAll<Name>` and `fetchAllMaybe<Name>` send one `getMultipleAccounts` request, which takes at most 100 addresses.
- The `identify` and `parse` functions do not check an instruction's `programAddress`; check it before parsing. An optional account that was left out holds the program address, and a parser returns `undefined` for it.
- A `parse<Name>Instruction` function does not check the instruction's discriminator. Identify the instruction first, as in the example, or call `parseDynamicBondingCurveInstruction`, which does both.
- An `emit_cpi!` event is the data of an inner instruction: 8 bytes of Anchor's event tag, then the event's discriminator and fields. Decode it with `get<Name>EventDecoder().decode(data, 8)`.
- `ConfigParameters`, `LiquidityDistributionConfig`, `LiquidityVestingInfoParams`, `LockedVestingParams`, `MigratedPoolMarketCapFeeSchedulerParams`, `PoolConfig` and `PoolFeeParameters` are the SDK's own types, not the generated types of the same names.

---

## Partner Functions

### createConfig

Deprecated: use [createConfig2](#createconfig2). `createConfig` rejects a quote mint with a non-zero transfer fee or a live transfer fee config authority.

Creates a new config key that will dictate the behavior of all pools created with this key. This is where you set the pool fees, migration options, the bonding curve shape, and more.

**Function**

```typescript
createConfig(params: CreateConfigParams): Promise<{ instructions: Instruction[] }>
```

**Parameters**

```typescript
interface CreateConfigParams {
    payer: TransactionSigner // The wallet paying for the transaction
    config: TransactionSigner // The config account address (generated by the partner)
    feeClaimer: Address // The wallet that will be able to claim the fee
    leftoverReceiver: Address // The wallet that will receive the bonding curve leftover
    quoteMint: Address // The quote mint address
    tokenBadge?: Address // Deprecated. The SDK derives the quote mint's token badge when the mint needs one
    poolFees: {
        baseFee: {
            cliffFeeNumerator: bigint // Initial fee numerator (base fee)
            firstFactor: number // feeScheduler: numberOfPeriod, rateLimiter: feeIncrementBps
            secondFactor: bigint // feeScheduler: periodFrequency, rateLimiter: maxLimiterDuration
            thirdFactor: bigint // feeScheduler: reductionFactor, rateLimiter: referenceAmount
            baseFeeMode: number // 0: FeeSchedulerLinear, 1: FeeSchedulerExponential. RateLimiter (2) is deprecated for new configs
        }
        dynamicFee: {
            // Optional dynamic fee
            binStep: number // u16 value representing the bin step in bps
            binStepU128: bigint // u128 value for a more accurate bin step
            filterPeriod: number // Minimum time that must pass between fee updates
            decayPeriod: number // Time after which the volatility reference resets to 0 (must be > filterPeriod)
            reductionFactor: number // Controls how quickly volatility decys over time
            variableFeeControl: number // Multiplier that determines how much volatility affects fees
            maxVolatilityAccumulator: number // Caps the maximum volatility that can be accumulated
        } | null
    }
    collectFeeMode: number // 0: QuoteToken, 1: OutputToken
    migrationOption: number // 1: DAMM v2. DAMM v1 (0) is deprecated for new configs
    activationType: number // 0: Slot, 1: Timestamp
    tokenType: number // 0: SPLToken, 1: Token2022
    tokenDecimal: number // The number of decimals for the token
    partnerLiquidityPercentage: number // The percentage of the LP that will be allocated to the partner in the graduated pool (0-100)
    partnerPermanentLockedLiquidityPercentage: number // The percentage of the LP that will be permanently locked for the partner in the graduated pool (0-100)
    creatorLiquidityPercentage: number // The percentage of the LP that will be allocated to the creator in the graduated pool (0-100)
    creatorPermanentLockedLiquidityPercentage: number // The percentage of the LP that will be permanently locked for the creator in the graduated pool (0-100)
    migrationQuoteThreshold: bigint // The quote threshold for migration
    sqrtStartPrice: bigint // The starting price of the pool
    lockedVesting: {
        // Optional locked vesting (0n for all fields for no vesting)
        amountPerPeriod: bigint // The amount of tokens that will be vested per period
        cliffDurationFromMigrationTime: bigint // The duration of the waiting time before the vesting starts
        frequency: bigint // The frequency of the vesting
        numberOfPeriod: bigint // The number of periods of the vesting
        cliffUnlockAmount: bigint // The amount of tokens that will be unlocked when vesting starts
    }
    migrationFeeOption: number // 0: Fixed 25bps, 1: Fixed 30bps, 2: Fixed 100bps, 3: Fixed 200bps, 4: Fixed 400bps, 5: Fixed 600bps, 6: Customizable (only for DAMM v2)
    tokenSupply: {
        // Optional token supply
        preMigrationTokenSupply: bigint // The token supply before migration
        postMigrationTokenSupply: bigint // The token supply after migration
    } | null
    creatorTradingFeePercentage: number // The percentage of the trading fee that will be allocated to the creator
    tokenUpdateAuthority: number // 0 - CreatorUpdateAuthority, 1 - Immutable, 2 - PartnerUpdateAuthority, 3 - CreatorUpdateAndMintAuthority, 4 - PartnerUpdateAndMintAuthority. 3 and 4 are rejected unless the config is a transfer-hook config
    migrationFee: {
        // Optional migration fee (set as 0 for feePercentage and creatorFeePercentage for no migration fee)
        feePercentage: number // The percentage of fee taken from migration quote threshold (0-99)
        creatorFeePercentage: number // The fee share percentage for the creator from the migration fee (0-100)
    }
    migratedPoolFee: {
        // Only when migrationOption = MET_DAMM_V2 (1) and migrationFeeOption = Customizable (6)
        collectFeeMode: number // 0: QuoteToken, 1: OutputToken, 2: Compounding
        dynamicFee: number // 0: Disabled, 1: Enabled
        poolFeeBps: number // The pool fee in basis points. Minimum 10, Maximum 1000 bps.
    }
    poolCreationFee: bigint // The pool creation fee
    partnerLiquidityVestingInfo: {
        vestingPercentage: number // The percentage of the liquidity that will be vested
        bpsPerPeriod: number // The basis points per period
        numberOfPeriods: number // The number of periods
        cliffDurationFromMigrationTime: number // The duration of the waiting time before the vesting starts
        frequency: number // The frequency of the vesting
    }
    creatorLiquidityVestingInfo: {
        vestingPercentage: number // The percentage of the liquidity that will be vested
        bpsPerPeriod: number // The basis points per period
        numberOfPeriods: number // The number of periods
        cliffDurationFromMigrationTime: number // The duration of the waiting time before the vesting starts
        frequency: number // The frequency of the vesting
    }
    migratedPoolBaseFeeMode: number // 0: FeeTimeSchedulerLinear, 1: FeeTimeSchedulerExponential, 3: FeeMarketCapSchedulerLinear, 4: FeeMarketCapSchedulerExponential (defaults to FeeTimeSchedulerLinear)
    migratedPoolMarketCapFeeSchedulerParams: {
        // Defaults to all 0. Configure only when migratedPoolBaseFeeMode = FeeMarketCapSchedulerLinear or FeeMarketCapSchedulerExponential
        numberOfPeriod: number // The number of periods
        sqrtPriceStepBps: number // The square root price step in basis points
        schedulerExpirationDuration: number // The scheduler expiration duration in seconds
        reductionFactor: bigint // The reduction factor
    }
    enableFirstSwapWithMinFee: boolean // Whether to enable first swap with minimum fee (defaults to false)
    compoundingFeeBps: number // 0 to 10_000 when migratedPoolFee.collectFeeMode = 2 (Compounding). 0 collects the trading fee in the quote token. Otherwise must be 0
    padding: ReadonlyUint8Array
    curve: {
        // The curve of the pool
        sqrtPrice: bigint // The square root of the curve point price
        liquidity: bigint // The liquidity of the curve point
    }[]
}
```

**Returns**

- `{ instructions }`. Signers: `payer`, `config`.

**Example**

```typescript
const { instructions } = await client.partner.createConfig({
    payer: wallet,
    config: configKeypair,
    feeClaimer: wallet.address,
    leftoverReceiver: wallet.address,
    quoteMint: address('So11111111111111111111111111111111111111112'),
    poolFees: {
        baseFee: {
            cliffFeeNumerator: 25000000n,
            firstFactor: 0,
            secondFactor: 0n,
            thirdFactor: 0n,
            baseFeeMode: BaseFeeMode.FeeSchedulerLinear,
        },
        dynamicFee: {
            binStep: 1,
            binStepU128: 1844674407370955n,
            filterPeriod: 10,
            decayPeriod: 120,
            reductionFactor: 1000,
            variableFeeControl: 100000,
            maxVolatilityAccumulator: 100000,
        },
    },
    activationType: 0,
    collectFeeMode: 0,
    migrationOption: 1,
    tokenType: 0,
    tokenDecimal: 9,
    migrationQuoteThreshold: 1000000000n,
    partnerLiquidityPercentage: 25,
    creatorLiquidityPercentage: 25,
    partnerPermanentLockedLiquidityPercentage: 25,
    creatorPermanentLockedLiquidityPercentage: 25,
    sqrtStartPrice: 58333726687135158n,
    lockedVesting: {
        amountPerPeriod: 0n,
        cliffDurationFromMigrationTime: 0n,
        frequency: 0n,
        numberOfPeriod: 0n,
        cliffUnlockAmount: 0n,
    },
    migrationFeeOption: 0,
    tokenSupply: null,
    creatorTradingFeePercentage: 0,
    tokenUpdateAuthority: 0,
    migrationFee: {
        feePercentage: 25,
        creatorFeePercentage: 50,
    },
    poolCreationFee: 1_000_000_000n,
    creatorLiquidityVestingInfo: {
        vestingPercentage: 0,
        bpsPerPeriod: 0,
        numberOfPeriods: 0,
        frequency: 0,
        cliffDurationFromMigrationTime: 0,
    },
    partnerLiquidityVestingInfo: {
        vestingPercentage: 0,
        bpsPerPeriod: 0,
        numberOfPeriods: 0,
        frequency: 0,
        cliffDurationFromMigrationTime: 0,
    },
    migratedPoolBaseFeeMode: DammV2BaseFeeMode.FeeTimeSchedulerLinear,
    migratedPoolMarketCapFeeSchedulerParams: {
        numberOfPeriod: 0,
        sqrtPriceStepBps: 0,
        schedulerExpirationDuration: 0,
        reductionFactor: 0n,
    },
    padding: new Uint8Array(2),
    curve: [
        {
            sqrtPrice: 233334906748540631n,
            liquidity: 622226417996106429201027821619672729n,
        },
        {
            sqrtPrice: 79226673521066979257578248091n,
            liquidity: 1n,
        },
    ],
    enableFirstSwapWithMinFee: false,
    compoundingFeeBps: 0,
    migratedPoolFee: {
        dynamicFee: 0,
        poolFeeBps: 0,
        collectFeeMode: 0,
    },
})
```

**Notes**

When creating a new configuration for a dynamic bonding curve, several validations are performed to ensure the parameters are valid:

**Pool Fees**

- Base fee cliff fee numerator must be at least MIN_FEE_NUMERATOR
- If using Fee Scheduler (Linear or Exponential):
    - All parameters (firstFactor, secondFactor, thirdFactor) must be set if any are set
    - For Linear mode, final fee must not be negative
    - Min and max fee numerators must be within valid range (MIN_FEE_NUMERATOR to MAX_FEE_NUMERATOR)
    - Cliff fee numerator must not exceed MAX_FEE_NUMERATOR
- If using Rate Limiter:
    - Deprecated for new configs and new pools. Existing rate-limiter pools can still be quoted and swapped.

**Fee Mode**

- Collect fee mode must be either `QuoteToken` (0) or `OutputToken` (1)

**Migration and Token Type**

- New configs must use DAMM v2 (`MigrationOption.MET_DAMM_V2`). DAMM v1 migration is deprecated for new configs and new pools.
- A quote mint that is not permissionless-supported needs an initialized DBC token badge. The SDK derives it with `deriveTokenBadgeAddress(quoteMint)` and throws when the mint has no initialized badge or when `tokenBadge` is a different address. `tokenBadge` is deprecated.
- An SPL Token quote mint is permissionless-supported. A Token-2022 quote mint is too when its only extensions are the metadata pointer, token metadata and a transfer fee config with a zero fee and a revoked authority. A fee is zero when its basis points are 0 or its maximum fee is 0. A non-zero transfer fee or a live transfer fee config authority is only accepted by `createConfig2`, and always needs a token badge.
- A Token-2022 config whose token update authority is `PartnerUpdateAuthority` or `PartnerUpdateAndMintAuthority` requires a non-default `feeClaimer`.
- `createConfig` and `createConfigWithTransferHook` reject those quote mints. Use `createConfig2`.

**Activation Type**

- Must be either Slot (0) or Timestamp (1)

**Graduated DAMM V1/V2 Pool Fee (migrationFeeOption)**

- Must be a valid option: FixedBps25 (0), FixedBps30 (1), FixedBps100 (2), FixedBps200 (3), FixedBps400 (4), FixedBps600 (5), Customizable (6)
- Customizable (6) is only allowed for DAMM V2 migration
- For fixed options (0-5), `migratedPoolFee`, `compoundingFeeBps`, `migratedPoolBaseFeeMode` and `migratedPoolMarketCapFeeSchedulerParams` must all be zero or their defaults. Non-zero values are rejected.
- A market cap fee scheduler (`migratedPoolBaseFeeMode` 3 or 4) requires `migrationFeeOption` to be `Customizable` (6). The `buildCurve*` functions throw when a fixed option is combined with `marketCapFeeSchedulerParams` or a migrated base fee mode other than `FeeTimeSchedulerLinear`.

**Migration Fee**

- Migration fee percentage must be between 0 and 99
- Creator fee percentage must be between 0 and 100

**Token Decimals**

- Must be between 6 and 9

**Liquidity Percentages (Graduated pool)**

- The sum of partner liquidity LP, creator liquidity LP, partner locked liquidity LP, creator locked liquidity LP, partner vested liquidity LP and creator vested liquidity LP percentages must equal 100(%).
- Must ensure that there is minimum 1000 bps of locked liquidity after 1 day duration (86400 seconds). The locked liquidity can be vested liquidity or permanently locked liquidity.

**Migration Quote Threshold**

- Must be greater than 0

**Price**

- Square root start price must be within valid range (MIN_SQRT_PRICE to MAX_SQRT_PRICE)

**Curve**

- Must have at least one point and not exceed MAX_CURVE_POINT
- First curve point must have sqrt price greater than sqrt start price and positive liquidity
- Curve points must be in ascending order by sqrt price
- All points must have positive liquidity
- Last point's sqrt price must not exceed MAX_SQRT_PRICE

**Locked Vesting**

- If the values are not all zeros (no Locked Vesting), then:
    - Frequency must be greater than 0
    - Total amount of tokens vested (cliffUnlockAmount + amountPerPeriod \* numberOfPeriod) must be greater than 0

**Token Supply**

- If specified:
    - Leftover receiver must be a valid non-default address
    - Post-migration supply must not exceed pre-migration supply
    - Pre-migration supply must be sufficient to cover minimum base supply with buffer
    - Post-migration supply must be sufficient to cover minimum base supply without buffer

**Token Update Authority**

- Must be either CreatorUpdateAuthority (0), Immutable (1), PartnerUpdateAuthority (2), CreatorUpdateAndMintAuthority (3), PartnerUpdateAndMintAuthority (4)
- Options 3 and 4 give the creator or partner mint authority. They are rejected unless the config is a transfer-hook config.

**Pool Creation Fee**

- Can be 0.
- If non-zero, must be between `1_000_000` and `100_000_000_000` lamports of SOL

**Migrated Pool Base Fee Mode**

- Must be either `FeeTimeSchedulerLinear` (0), `FeeTimeSchedulerExponential` (1), `FeeMarketCapSchedulerLinear` (3), `FeeMarketCapSchedulerExponential` (4)
- `FeeTimeSchedulerLinear` (0) and `FeeTimeSchedulerExponential` (1) required `migratedPoolMarketCapFeeSchedulerParams` to be all set to 0.
- `FeeMarketCapSchedulerLinear` (3) and `FeeMarketCapSchedulerExponential` (4) required `migratedPoolMarketCapFeeSchedulerParams` to be provided.

- **Migrated Pool MarketCap Fee Scheduler Params**

- If `migratedPoolBaseFeeMode` is `FeeMarketCapSchedulerLinear` or `FeeMarketCapSchedulerExponential`, then `migratedPoolMarketCapFeeSchedulerParams` must be provided. Else set all parameter to 0.

- **Enable First Swap With Minimum Fee**

- Enable only when you want to concatenate a swap instruction with create pool instruction in a single transaction.

**Migrated Pool Fee**

- Configures the graduated pool fee parameters for the migrated DAMM V2 pool.
- Only applies when `migrationOption = MET_DAMM_V2` (1).
- When using `migrationFeeOption = Customizable` (6), you can configure `collectFeeMode`, `dynamicFee` and `poolFeeBps` in `migratedPoolFee`. `compoundingFeeBps` is a top-level field of the config, not part of `migratedPoolFee`. It must be 0 unless `collectFeeMode` is `Compounding` (2), and at most 10_000.
- When `migratedPoolMarketCapFeeSchedulerParams` is configured:
    - `poolFeeBps` must be greater than 0 (serves as the starting/cliff fee for the market cap scheduler).
    - `migratedPoolBaseFeeMode` must be `FeeMarketCapSchedulerLinear` (3) or `FeeMarketCapSchedulerExponential` (4).
    - The fee after the last period must be at least 1 bps.
    - The `buildCurve*` functions take `endingBaseFeeBps` and require it to be strictly less than `migratedPoolFee.poolFeeBps`.
- `MigrationOption.MET_DAMM` (DAMM V1) is rejected for new configs.

---

### createConfig2

Creates a config through `create_config2`. This is the instruction that accepts a base-mint transfer fee and a quote mint with a non-zero transfer fee or a live transfer fee config authority.

`createConfig` is deprecated. It still creates a config with no base transfer fee, and the program rejects the quote mints above.

**Function**

```typescript
createConfig2(params: CreateConfig2Params): Promise<{ instructions: Instruction[] }>
```

**Parameters**

`CreateConfig2Params` is `CreateConfigParams` plus:

```typescript
transferFeeParameters?: {
    transferFeeBasisPoints: number // 0 to 1000 (10%). The object always creates a TransferFeeConfig, including at 0
    withheldAuthority: number // 0: Partner, 1: Creator
    migratedTransferFeeAuthorityOption: number // 0: Immutable, 1: RevokeZeroFee, 2: Creator, 3: Partner
} | null
```

Pass `null` or omit the field when the base mint has no transfer fee, including when only the quote mint has one.

`createConfigAndPool` and `createConfigAndPoolWithFirstBuy` always call `createConfig2`. Omitting `transferFeeParameters` is the same as passing `null`.

**Returns**

- `{ instructions }`. Signers: `payer`, `config`.

**Example**

```typescript
const { instructions } = await client.partner.createConfig2({
    payer: wallet,
    config: configKeypair,
    feeClaimer: wallet.address,
    leftoverReceiver: wallet.address,
    quoteMint: NATIVE_MINT,
    ...configParameters,
    transferFeeParameters: {
        transferFeeBasisPoints: 250,
        withheldAuthority: TransferFeeWithheldAuthority.Partner,
        migratedTransferFeeAuthorityOption:
            MigratedTransferFeeAuthorityOption.Immutable,
    },
})
```

**Notes**

- Passing `transferFeeParameters` requires `tokenType` Token-2022 and basis points of at most 1000. The base mint is created with that fee and `maximumFee = u64::MAX`, and `PoolConfig.transferFeeFlag` is set to 1. This includes 0 basis points. 0 basis points are rejected when `migratedTransferFeeAuthorityOption` is `Immutable` or `RevokeZeroFee`.
- A partner withheld authority or a partner migrated authority requires a non-default `feeClaimer`.
- When `transferFeeParameters` is set, or the quote mint has a non-zero transfer fee or a live transfer fee config authority, the config must use a constant token supply (`preMigrationTokenSupply == postMigrationTokenSupply`), no locked vesting, `MigrationFeeOption.Customizable`, and `MigratedCollectFeeMode.Compounding`.
- New configs are `PoolConfig.version` 1. A legacy config (`version` 0) cannot initialize a pool on a quote mint with a non-zero transfer fee or a live transfer fee config authority. Transfer-hook pool initialization rejects those quote mints at any version.
- A base or quote transfer fee lowers what DAMM v2 receives at migration. The program keeps the migration price at or below the budget ratio by depositing the side that lost the larger share as is and scaling the other side: quote rounds down, base rounds up. The migrated pool starts with less liquidity. The amount not deposited is added to the protocol migration fee.
- Swap quotes read the base transfer fee from `config.transferFeeFlag` unless `baseMint` is passed. Flag 1 means the config created a TransferFeeConfig. For a Token-2022 quote mint they throw unless `quoteMint` and `currentEpoch` are passed. `getSwapQuoteTransferFees(rpc, config, { baseMint })` fetches the quote mint, the base mint, and the current epoch. See [swapQuote2](#swapquote2).

---

### createConfigWithTransferHook

Creates a Token-2022 transfer-hook config. This is the transfer-hook variant of `createConfig` and stores the transfer-hook program in the config account.

**Function**

```typescript
createConfigWithTransferHook(
        params: CreateConfigWithTransferHookParams
    ): Promise<{ instructions: Instruction[] }>
```

**Parameters**

```typescript
type CreateConfigWithTransferHookParams = CreateConfigParams & {
    transferHookProgram: Address // The Token-2022 transfer-hook program for pools created from this config
}
```

**Returns**

- `{ instructions }`. Signers: `payer`, `config`.

**Example**

```typescript
// curveParams: the BuildCurveParams from the buildCurve example, with tokenType set to TokenType.Token2022
const curveConfig = buildCurve(curveParams)

const { instructions } = await client.partner.createConfigWithTransferHook({
    payer: wallet,
    config: configKeypair,
    feeClaimer: wallet.address,
    leftoverReceiver: wallet.address,
    quoteMint: NATIVE_MINT,
    transferHookProgram: transferHookProgramId,
    ...curveConfig,
})
```

**Notes**

- Use this function for Token-2022 base mints that should run a transfer-hook program on transfers.
- The config's `tokenType` must be `TokenType.Token2022`.
- `tokenUpdateAuthority` options 3 (`CreatorUpdateAndMintAuthority`) and 4 (`PartnerUpdateAndMintAuthority`) are accepted only by this function.
- The config keypair must sign the transaction.

---

### createConfigAndPool

Creates a config key and a token pool in a single transaction. The transaction exceeds the 1232-byte limit once the curve has 8 or more points, which includes every `buildCurveWithLiquidityWeights` result (16 points). For those curves use [createConfigAndPoolWithFirstBuy](#createconfigandpoolwithfirstbuy), which returns the config and pool instructions separately.

**Function**

```typescript
createConfigAndPool(
        params: CreateConfigAndPoolParams
    ): Promise<{ instructions: Instruction[] }>
```

**Parameters**

```typescript
interface CreateConfigAndPoolParams {
    payer: TransactionSigner // The wallet paying for the transaction
    config: TransactionSigner // The config account address (generated by the partner)
    feeClaimer: Address // The wallet that will be able to claim the fee
    leftoverReceiver: Address // The wallet that will receive the bonding curve leftover
    quoteMint: Address // The quote mint address
    tokenBadge?: Address // Deprecated. The SDK derives the quote mint's token badge when the mint needs one
    poolFees: {
        baseFee: {
            cliffFeeNumerator: bigint // Initial fee numerator (base fee)
            firstFactor: number // feeScheduler: numberOfPeriod, rateLimiter: feeIncrementBps
            secondFactor: bigint // feeScheduler: periodFrequency, rateLimiter: maxLimiterDuration
            thirdFactor: bigint // feeScheduler: reductionFactor, rateLimiter: referenceAmount
            baseFeeMode: number // 0: FeeSchedulerLinear, 1: FeeSchedulerExponential. RateLimiter (2) is deprecated for new configs
        }
        dynamicFee: {
            // Optional dynamic fee
            binStep: number // u16 value representing the bin step in bps
            binStepU128: bigint // u128 value for a more accurate bin step
            filterPeriod: number // Minimum time that must pass between fee updates
            decayPeriod: number // Time after which the volatility reference resets to 0 (must be > filterPeriod)
            reductionFactor: number // Controls how quickly volatility decys over time
            variableFeeControl: number // Multiplier that determines how much volatility affects fees
            maxVolatilityAccumulator: number // Caps the maximum volatility that can be accumulated
        } | null
    }
    collectFeeMode: number // 0: QuoteToken, 1: OutputToken
    migrationOption: number // 1: DAMM v2. DAMM v1 (0) is deprecated for new configs
    activationType: number // 0: Slot, 1: Timestamp
    tokenType: number // 0: SPLToken, 1: Token2022
    tokenDecimal: number // The number of decimals for the token
    partnerLiquidityPercentage: number // The percentage of the LP that will be allocated to the partner in the graduated pool (0-100)
    partnerPermanentLockedLiquidityPercentage: number // The percentage of the LP that will be permanently locked for the partner in the graduated pool (0-100)
    creatorLiquidityPercentage: number // The percentage of the LP that will be allocated to the creator in the graduated pool (0-100)
    creatorPermanentLockedLiquidityPercentage: number // The percentage of the LP that will be permanently locked for the creator in the graduated pool (0-100)
    migrationQuoteThreshold: bigint // The quote threshold for migration
    sqrtStartPrice: bigint // The starting price of the pool
    lockedVesting: {
        // Optional locked vesting (0n for all fields for no vesting)
        amountPerPeriod: bigint // The amount of tokens that will be vested per period
        cliffDurationFromMigrationTime: bigint // The duration of the waiting time before the vesting starts
        frequency: bigint // The frequency of the vesting
        numberOfPeriod: bigint // The number of periods of the vesting
        cliffUnlockAmount: bigint // The amount of tokens that will be unlocked when vesting starts
    }
    migrationFeeOption: number // 0: Fixed 25bps, 1: Fixed 30bps, 2: Fixed 100bps, 3: Fixed 200bps, 4: Fixed 400bps, 5: Fixed 600bps, 6: Customizable (only for DAMM v2)
    tokenSupply: {
        // Optional token supply
        preMigrationTokenSupply: bigint // The token supply before migration
        postMigrationTokenSupply: bigint // The token supply after migration
    } | null
    creatorTradingFeePercentage: number // The percentage of the trading fee that will be allocated to the creator
    transferFeeParameters?: TransferFeeParameters | null // The base mint transfer fee, see createConfig2. Omitting it is the same as null
    tokenUpdateAuthority: number // 0 - CreatorUpdateAuthority, 1 - Immutable, 2 - PartnerUpdateAuthority, 3 - CreatorUpdateAndMintAuthority, 4 - PartnerUpdateAndMintAuthority. 3 and 4 are rejected unless the config is a transfer-hook config
    migrationFee: {
        // Optional migration fee (set as 0 for feePercentage and creatorFeePercentage for no migration fee)
        feePercentage: number // The percentage of fee taken from migration quote threshold (0-99)
        creatorFeePercentage: number // The fee share percentage for the creator from the migration fee (0-100)
    }
    migratedPoolFee: {
        // Only when migrationOption = MET_DAMM_V2 (1) and migrationFeeOption = Customizable (6)
        collectFeeMode: number // 0: QuoteToken, 1: OutputToken, 2: Compounding
        dynamicFee: number // 0: Disabled, 1: Enabled
        poolFeeBps: number // The pool fee in basis points. Minimum 10, Maximum 1000 bps.
    }
    migratedPoolBaseFeeMode: number // 0: FeeTimeSchedulerLinear, 1: FeeTimeSchedulerExponential, 3: FeeMarketCapSchedulerLinear, 4: FeeMarketCapSchedulerExponential (defaults to FeeTimeSchedulerLinear)
    migratedPoolMarketCapFeeSchedulerParams: {
        // Defaults to all 0. Configure only when migratedPoolBaseFeeMode = FeeMarketCapSchedulerLinear or FeeMarketCapSchedulerExponential
        numberOfPeriod: number // The number of periods
        sqrtPriceStepBps: number // The square root price step in basis points
        schedulerExpirationDuration: number // The scheduler expiration duration in seconds
        reductionFactor: bigint // The reduction factor
    }
    enableFirstSwapWithMinFee: boolean // Whether to enable first swap with minimum fee (defaults to false)
    compoundingFeeBps: number // 0 to 10_000 when migratedPoolFee.collectFeeMode = 2 (Compounding). 0 collects the trading fee in the quote token. Otherwise must be 0
    poolCreationFee: bigint // The pool creation fee
    partnerLiquidityVestingInfo: {
        vestingPercentage: number // The percentage of the liquidity that will be vested
        bpsPerPeriod: number // The basis points per period
        numberOfPeriods: number // The number of periods
        cliffDurationFromMigrationTime: number // The duration of the waiting time before the vesting starts
        frequency: number // The frequency of the vesting
    }
    creatorLiquidityVestingInfo: {
        vestingPercentage: number // The percentage of the liquidity that will be vested
        bpsPerPeriod: number // The basis points per period
        numberOfPeriods: number // The number of periods
        cliffDurationFromMigrationTime: number // The duration of the waiting time before the vesting starts
        frequency: number // The frequency of the vesting
    }
    padding: ReadonlyUint8Array
    curve: {
        // The curve of the pool
        sqrtPrice: bigint // The square root of the curve point price
        liquidity: bigint // The liquidity of the curve point
    }[]
    preCreatePoolParam: {
        baseMint: TransactionSigner // The base mint address (generated by you)
        name: string // The name of the pool
        symbol: string // The symbol of the pool
        uri: string // The uri of the pool
        poolCreator: TransactionSigner // The pool creator of the transaction
    }
}
```

**Returns**

- `{ instructions }`. Signers: `payer`, `config`, `preCreatePoolParam.baseMint`, `preCreatePoolParam.poolCreator`.

**Example**

```typescript
const { instructions } = await client.partner.createConfigAndPool({
    payer: wallet,
    config: configKeypair,
    feeClaimer: wallet.address,
    leftoverReceiver: wallet.address,
    quoteMint: address('So11111111111111111111111111111111111111112'),
    poolFees: {
        baseFee: {
            cliffFeeNumerator: 25000000n,
            firstFactor: 0,
            secondFactor: 0n,
            thirdFactor: 0n,
            baseFeeMode: BaseFeeMode.FeeSchedulerLinear,
        },
        dynamicFee: {
            binStep: 1,
            binStepU128: 1844674407370955n,
            filterPeriod: 10,
            decayPeriod: 120,
            reductionFactor: 1000,
            variableFeeControl: 100000,
            maxVolatilityAccumulator: 100000,
        },
    },
    activationType: 0,
    collectFeeMode: 0,
    migrationOption: 1,
    tokenType: 0,
    tokenDecimal: 9,
    migrationQuoteThreshold: 1000000000n,
    partnerLiquidityPercentage: 25,
    creatorLiquidityPercentage: 25,
    partnerPermanentLockedLiquidityPercentage: 25,
    creatorPermanentLockedLiquidityPercentage: 25,
    sqrtStartPrice: 58333726687135158n,
    lockedVesting: {
        amountPerPeriod: 0n,
        cliffDurationFromMigrationTime: 0n,
        frequency: 0n,
        numberOfPeriod: 0n,
        cliffUnlockAmount: 0n,
    },
    migrationFeeOption: 0,
    tokenSupply: null,
    creatorTradingFeePercentage: 0,
    tokenUpdateAuthority: 0,
    migrationFee: {
        feePercentage: 25,
        creatorFeePercentage: 50,
    },
    poolCreationFee: 1_000_000_000n,
    creatorLiquidityVestingInfo: {
        vestingPercentage: 0,
        bpsPerPeriod: 0,
        numberOfPeriods: 0,
        frequency: 0,
        cliffDurationFromMigrationTime: 0,
    },
    partnerLiquidityVestingInfo: {
        vestingPercentage: 0,
        bpsPerPeriod: 0,
        numberOfPeriods: 0,
        frequency: 0,
        cliffDurationFromMigrationTime: 0,
    },
    migratedPoolBaseFeeMode: DammV2BaseFeeMode.FeeTimeSchedulerLinear,
    migratedPoolMarketCapFeeSchedulerParams: {
        numberOfPeriod: 0,
        sqrtPriceStepBps: 0,
        schedulerExpirationDuration: 0,
        reductionFactor: 0n,
    },
    padding: new Uint8Array(2),
    curve: [
        {
            sqrtPrice: 233334906748540631n,
            liquidity: 622226417996106429201027821619672729n,
        },
        {
            sqrtPrice: 79226673521066979257578248091n,
            liquidity: 1n,
        },
    ],
    enableFirstSwapWithMinFee: false,
    compoundingFeeBps: 0,
    migratedPoolFee: {
        dynamicFee: 0,
        poolFeeBps: 0,
        collectFeeMode: 0,
    },
    preCreatePoolParam: {
        baseMint: baseMintKeypair,
        name: 'Meteora',
        symbol: 'MET',
        uri: 'https://launch.meteora.ag/icons/logo.svg',
        poolCreator: wallet,
    },
})
```

**Notes**

- The poolCreator is required to sign when creating the pool.
- You can use any of the build curve functions to create the curve configuration.

---

### createConfigAndPoolWithTransferHook

Creates a transfer-hook config and initializes a Token-2022 transfer-hook pool in a single transaction. The transaction exceeds the 1232-byte limit once the curve has 8 or more points, which includes every `buildCurveWithLiquidityWeights` result (16 points). For those curves use [createConfigAndPoolWithFirstBuyWithTransferHook](#createconfigandpoolwithfirstbuywithtransferhook), which returns the config and pool instructions separately.

**Function**

```typescript
createConfigAndPoolWithTransferHook(
        params: CreateConfigAndPoolWithTransferHookParams
    ): Promise<{ instructions: Instruction[] }>
```

**Parameters**

```typescript
type CreateConfigAndPoolWithTransferHookParams =
    CreateConfigWithTransferHookParams & {
        preCreatePoolParam: {
            baseMint: TransactionSigner // The base mint address (generated by you)
            name: string // The name of the pool
            symbol: string // The symbol of the pool
            uri: string // The URI of the pool
            poolCreator: TransactionSigner // The pool creator of the transaction
        }
    }
```

**Returns**

- `{ instructions }`. Signers: `payer`, `config`, `preCreatePoolParam.baseMint`, `preCreatePoolParam.poolCreator`.

**Example**

```typescript
// curveParams: the BuildCurveParams from the buildCurve example, with tokenType set to TokenType.Token2022
const curveConfig = buildCurve(curveParams)

const { instructions } =
    await client.partner.createConfigAndPoolWithTransferHook({
        payer: wallet,
        config: configKeypair,
        feeClaimer: partner.address,
        leftoverReceiver: partner.address,
        quoteMint: NATIVE_MINT,
        transferHookProgram: transferHookProgramId,
        ...curveConfig,
        preCreatePoolParam: {
            baseMint: baseMintKeypair,
            name: 'Meteora',
            symbol: 'MET',
            uri: 'https://launch.meteora.ag/icons/logo.svg',
            poolCreator: poolCreator,
        },
    })
```

**Notes**

- This function combines `createConfigWithTransferHook` and `createPoolWithTransferHook` into one transaction.
- The config's `tokenType` must be `TokenType.Token2022`.
- The transfer-hook program is initialized on the pool's base mint.

---

### createConfigAndPoolWithFirstBuy

Creates a config key and a token pool and buys the token immediately.

**Function**

```typescript
createConfigAndPoolWithFirstBuy(
        params: CreateConfigAndPoolWithFirstBuyParams
    ): Promise<{
        createConfigInstructions: Instruction[]
        createPoolWithFirstBuyInstructions: Instruction[]
    }>
```

**Parameters**

```typescript
interface CreateConfigAndPoolWithFirstBuyParams {
    payer: TransactionSigner // The wallet paying for the transaction
    config: TransactionSigner // The config account address (generated by the partner)
    feeClaimer: Address // The wallet that will be able to claim the fee
    leftoverReceiver: Address // The wallet that will receive the bonding curve leftover
    quoteMint: Address // The quote mint address
    tokenBadge?: Address // Deprecated. The SDK derives the quote mint's token badge when the mint needs one
    poolFees: {
        baseFee: {
            cliffFeeNumerator: bigint // Initial fee numerator (base fee)
            firstFactor: number // feeScheduler: numberOfPeriod, rateLimiter: feeIncrementBps
            secondFactor: bigint // feeScheduler: periodFrequency, rateLimiter: maxLimiterDuration
            thirdFactor: bigint // feeScheduler: reductionFactor, rateLimiter: referenceAmount
            baseFeeMode: number // 0: FeeSchedulerLinear, 1: FeeSchedulerExponential. RateLimiter (2) is deprecated for new configs
        }
        dynamicFee: {
            // Optional dynamic fee
            binStep: number // u16 value representing the bin step in bps
            binStepU128: bigint // u128 value for a more accurate bin step
            filterPeriod: number // Minimum time that must pass between fee updates
            decayPeriod: number // Time after which the volatility reference resets to 0 (must be > filterPeriod)
            reductionFactor: number // Controls how quickly volatility decys over time
            variableFeeControl: number // Multiplier that determines how much volatility affects fees
            maxVolatilityAccumulator: number // Caps the maximum volatility that can be accumulated
        } | null
    }
    collectFeeMode: number // 0: QuoteToken, 1: OutputToken
    migrationOption: number // 1: DAMM v2. DAMM v1 (0) is deprecated for new configs
    activationType: number // 0: Slot, 1: Timestamp
    tokenType: number // 0: SPLToken, 1: Token2022
    tokenDecimal: number // The number of decimals for the token
    partnerLiquidityPercentage: number // The percentage of the LP that will be allocated to the partner in the graduated pool (0-100)
    partnerPermanentLockedLiquidityPercentage: number // The percentage of the LP that will be permanently locked for the partner in the graduated pool (0-100)
    creatorLiquidityPercentage: number // The percentage of the LP that will be allocated to the creator in the graduated pool (0-100)
    creatorPermanentLockedLiquidityPercentage: number // The percentage of the LP that will be permanently locked for the creator in the graduated pool (0-100)
    migrationQuoteThreshold: bigint // The quote threshold for migration
    sqrtStartPrice: bigint // The starting price of the pool
    lockedVesting: {
        // Optional locked vesting (0n for all fields for no vesting)
        amountPerPeriod: bigint // The amount of tokens that will be vested per period
        cliffDurationFromMigrationTime: bigint // The duration of the waiting time before the vesting starts
        frequency: bigint // The frequency of the vesting
        numberOfPeriod: bigint // The number of periods of the vesting
        cliffUnlockAmount: bigint // The amount of tokens that will be unlocked when vesting starts
    }
    migrationFeeOption: number // 0: Fixed 25bps, 1: Fixed 30bps, 2: Fixed 100bps, 3: Fixed 200bps, 4: Fixed 400bps, 5: Fixed 600bps, 6: Customizable (only for DAMM v2)
    tokenSupply: {
        // Optional token supply
        preMigrationTokenSupply: bigint // The token supply before migration
        postMigrationTokenSupply: bigint // The token supply after migration
    } | null
    creatorTradingFeePercentage: number // The percentage of the trading fee that will be allocated to the creator
    transferFeeParameters?: TransferFeeParameters | null // The base mint transfer fee, see createConfig2. Omitting it is the same as null
    tokenUpdateAuthority: number // 0 - CreatorUpdateAuthority, 1 - Immutable, 2 - PartnerUpdateAuthority, 3 - CreatorUpdateAndMintAuthority, 4 - PartnerUpdateAndMintAuthority. 3 and 4 are rejected unless the config is a transfer-hook config
    migrationFee: {
        // Optional migration fee (set as 0 for feePercentage and creatorFeePercentage for no migration fee)
        feePercentage: number // The percentage of fee taken from migration quote threshold (0-99)
        creatorFeePercentage: number // The fee share percentage for the creator from the migration fee (0-100)
    }
    migratedPoolFee: {
        // Only when migrationOption = MET_DAMM_V2 (1) and migrationFeeOption = Customizable (6)
        collectFeeMode: number // 0: QuoteToken, 1: OutputToken, 2: Compounding
        dynamicFee: number // 0: Disabled, 1: Enabled
        poolFeeBps: number // The pool fee in basis points. Minimum 10, Maximum 1000 bps.
    }
    migratedPoolBaseFeeMode: number // 0: FeeTimeSchedulerLinear, 1: FeeTimeSchedulerExponential, 3: FeeMarketCapSchedulerLinear, 4: FeeMarketCapSchedulerExponential (defaults to FeeTimeSchedulerLinear)
    migratedPoolMarketCapFeeSchedulerParams: {
        // Defaults to all 0. Configure only when migratedPoolBaseFeeMode = FeeMarketCapSchedulerLinear or FeeMarketCapSchedulerExponential
        numberOfPeriod: number // The number of periods
        sqrtPriceStepBps: number // The square root price step in basis points
        schedulerExpirationDuration: number // The scheduler expiration duration in seconds
        reductionFactor: bigint // The reduction factor
    }
    enableFirstSwapWithMinFee: boolean // Whether to enable first swap with minimum fee (defaults to false)
    compoundingFeeBps: number // 0 to 10_000 when migratedPoolFee.collectFeeMode = 2 (Compounding). 0 collects the trading fee in the quote token. Otherwise must be 0
    poolCreationFee: bigint // The pool creation fee
    partnerLiquidityVestingInfo: {
        vestingPercentage: number // The percentage of the liquidity that will be vested
        bpsPerPeriod: number // The basis points per period
        numberOfPeriods: number // The number of periods
        cliffDurationFromMigrationTime: number // The duration of the waiting time before the vesting starts
        frequency: number // The frequency of the vesting
    }
    creatorLiquidityVestingInfo: {
        vestingPercentage: number // The percentage of the liquidity that will be vested
        bpsPerPeriod: number // The basis points per period
        numberOfPeriods: number // The number of periods
        cliffDurationFromMigrationTime: number // The duration of the waiting time before the vesting starts
        frequency: number // The frequency of the vesting
    }
    padding: ReadonlyUint8Array
    curve: {
        // The curve of the pool
        sqrtPrice: bigint // The square root of the curve point price
        liquidity: bigint // The liquidity of the curve point
    }[]
    preCreatePoolParam: {
        baseMint: TransactionSigner // The base mint address (generated by you)
        name: string // The name of the pool
        symbol: string // The symbol of the pool
        uri: string // The uri of the pool
        poolCreator: TransactionSigner // The pool creator of the transaction
    }
    firstBuyParam?: {
        // Optional first buy param
        buyer: TransactionSigner // The buyer of the transaction
        receiver?: Address // Optional: The receiver of the transaction
        buyAmount: bigint // The quote token amount to spend
        minimumAmountOut: bigint // The minimum amount of tokens to receive
        referralTokenAccount: Address | null // The referral token account (optional)
    }
}
```

**Returns**

An object of instructions containing:

- `createConfigInstructions`: the config creation instructions. Signers: `payer`, `config`.
- `createPoolWithFirstBuyInstructions`: the pool creation instructions, with first-buy instructions included when `firstBuyParam` is provided and `buyAmount > 0`. Signers: `payer`, `preCreatePoolParam.baseMint`, `preCreatePoolParam.poolCreator`, and `firstBuyParam.buyer` when the first buy is included.

**Example**

```typescript
const amountIn = await prepareSwapAmountParam(1, NATIVE_MINT, rpc)

const { createConfigInstructions, createPoolWithFirstBuyInstructions } =
    await client.partner.createConfigAndPoolWithFirstBuy({
        payer: wallet,
        config: configKeypair,
        feeClaimer: wallet.address,
        leftoverReceiver: wallet.address,
        quoteMint: address('So11111111111111111111111111111111111111112'),
        poolFees: {
            baseFee: {
                cliffFeeNumerator: 25000000n,
                firstFactor: 0,
                secondFactor: 0n,
                thirdFactor: 0n,
                baseFeeMode: BaseFeeMode.FeeSchedulerLinear,
            },
            dynamicFee: {
                binStep: 1,
                binStepU128: 1844674407370955n,
                filterPeriod: 10,
                decayPeriod: 120,
                reductionFactor: 1000,
                variableFeeControl: 100000,
                maxVolatilityAccumulator: 100000,
            },
        },
        activationType: 0,
        collectFeeMode: 0,
        migrationOption: 1,
        tokenType: 0,
        tokenDecimal: 9,
        migrationQuoteThreshold: 1000000000n,
        partnerLiquidityPercentage: 25,
        creatorLiquidityPercentage: 25,
        partnerPermanentLockedLiquidityPercentage: 25,
        creatorPermanentLockedLiquidityPercentage: 25,
        sqrtStartPrice: 58333726687135158n,
        lockedVesting: {
            amountPerPeriod: 0n,
            cliffDurationFromMigrationTime: 0n,
            frequency: 0n,
            numberOfPeriod: 0n,
            cliffUnlockAmount: 0n,
        },
        migrationFeeOption: 0,
        tokenSupply: null,
        creatorTradingFeePercentage: 0,
        tokenUpdateAuthority: 0,
        migrationFee: {
            feePercentage: 25,
            creatorFeePercentage: 50,
        },
        poolCreationFee: 1_000_000_000n,
        creatorLiquidityVestingInfo: {
            vestingPercentage: 0,
            bpsPerPeriod: 0,
            numberOfPeriods: 0,
            frequency: 0,
            cliffDurationFromMigrationTime: 0,
        },
        partnerLiquidityVestingInfo: {
            vestingPercentage: 0,
            bpsPerPeriod: 0,
            numberOfPeriods: 0,
            frequency: 0,
            cliffDurationFromMigrationTime: 0,
        },
        migratedPoolBaseFeeMode: DammV2BaseFeeMode.FeeTimeSchedulerLinear,
        migratedPoolMarketCapFeeSchedulerParams: {
            numberOfPeriod: 0,
            sqrtPriceStepBps: 0,
            schedulerExpirationDuration: 0,
            reductionFactor: 0n,
        },
        padding: new Uint8Array(2),
        curve: [
            {
                sqrtPrice: 233334906748540631n,
                liquidity: 622226417996106429201027821619672729n,
            },
            {
                sqrtPrice: 79226673521066979257578248091n,
                liquidity: 1n,
            },
        ],
        enableFirstSwapWithMinFee: false,
        compoundingFeeBps: 0,
        migratedPoolFee: {
            dynamicFee: 0,
            poolFeeBps: 0,
            collectFeeMode: 0,
        },
        preCreatePoolParam: {
            baseMint: baseMintKeypair,
            name: 'Meteora',
            symbol: 'MET',
            uri: 'https://launch.meteora.ag/icons/logo.svg',
            poolCreator: wallet,
        },
        firstBuyParam: {
            buyer: wallet,
            buyAmount: amountIn,
            minimumAmountOut: 1n,
            referralTokenAccount: null,
        },
    })
```

**Notes**

- The `createConfigInstructions` require the payer and config to sign the transaction.
- The `createPoolWithFirstBuyInstructions` require the payer, poolCreator, and baseMint to sign the transaction. If `firstBuyParam` is provided with `buyAmount > 0`, it also requires buyer/payer signatures for the appended first-buy instructions.
- If the `firstBuyParam` is not provided, `createPoolWithFirstBuyInstructions` includes only pool-creation instructions.
- The `receiver` parameter is an optional account. If provided, the token will be sent to the receiver address.

---

### createConfigAndPoolWithFirstBuyWithTransferHook

Creates a transfer-hook config and returns pool creation instructions that can include an initial transfer-hook buy.

**Function**

```typescript
createConfigAndPoolWithFirstBuyWithTransferHook(
        params: CreateConfigAndPoolWithFirstBuyWithTransferHookParams
    ): Promise<{
        createConfigInstructions: Instruction[]
        createPoolWithFirstBuyInstructions: Instruction[]
    }>
```

**Parameters**

```typescript
type CreateConfigAndPoolWithFirstBuyWithTransferHookParams =
    CreateConfigAndPoolWithTransferHookParams & {
        firstBuyParam?: {
            buyer: TransactionSigner // The buyer of the transaction
            receiver?: Address // Optional receiver of the bought tokens
            buyAmount: bigint // The quote token amount to spend
            minimumAmountOut: bigint // The minimum base token amount to receive
            referralTokenAccount: Address | null // The referral token account (optional)
            transferHookAccountsInfo: TransferHookAccountsInfo // The slice info for transferHookAccounts
            transferHookAccounts: AccountMeta[] // The transfer-hook remaining accounts for the base mint
        }
    }
```

**Returns**

An object of instructions containing:

- `createConfigInstructions`: the transfer-hook config creation instructions. Signers: `payer`, `config`.
- `createPoolWithFirstBuyInstructions`: the transfer-hook pool creation instructions, with first-buy instructions included when `firstBuyParam` is provided and `buyAmount > 0`. Signers: `payer`, `preCreatePoolParam.baseMint`, `preCreatePoolParam.poolCreator`, and `firstBuyParam.buyer` when the first buy is included.

**Example**

```typescript
const amountIn = await prepareSwapAmountParam(1, NATIVE_MINT, rpc)

// curveParams: the BuildCurveParams from the buildCurve example, with tokenType set to TokenType.Token2022
const curveConfig = buildCurve(curveParams)

const { createConfigInstructions, createPoolWithFirstBuyInstructions } =
    await client.partner.createConfigAndPoolWithFirstBuyWithTransferHook({
        payer: wallet,
        config: configKeypair,
        feeClaimer: partner.address,
        leftoverReceiver: partner.address,
        quoteMint: NATIVE_MINT,
        transferHookProgram: transferHookProgramId,
        ...curveConfig,
        preCreatePoolParam: {
            baseMint: baseMintKeypair,
            name: 'Meteora',
            symbol: 'MET',
            uri: 'https://launch.meteora.ag/icons/logo.svg',
            poolCreator: poolCreator,
        },
        firstBuyParam: {
            buyer: wallet,
            buyAmount: amountIn,
            minimumAmountOut: 1n,
            referralTokenAccount: null,
            // the hook's accounts for baseMint, as AccountMeta[]
            transferHookAccounts,
            transferHookAccountsInfo: {
                slices: [
                    {
                        accountsType: AccountsType.TransferHookBase,
                        length: transferHookAccounts.length,
                    },
                ],
            },
        },
    })
```

**Notes**

- `transferHookAccountsInfo` and `transferHookAccounts` are required. The base mint does not exist yet, so neither the SDK nor `addExtraAccountMetasForExecute` can read the hook's accounts from chain, and an empty list throws. Derive them yourself: the extra account meta list PDA of the hook program for `baseMint`, the accounts that list will hold, and the hook program, with one `AccountsType.TransferHookBase` slice per buy giving their count.
- The hook's extra account meta list for `baseMint` cannot exist before the pool creates the mint either. Insert its initialize instruction right after the pool initialization instruction, before the first buy.
- The config's `tokenType` must be `TokenType.Token2022`.

---

### createPartnerMetadata

Creates a new partner metadata account. This partner metadata will be tagged to a wallet address that holds the config keys.

**Function**

```typescript
createPartnerMetadata(
        params: CreatePartnerMetadataParams
    ): Promise<{ instructions: Instruction[] }>
```

**Parameters**

```typescript
interface CreatePartnerMetadataParams {
    name: string // The name of the partner
    website: string // The website of the partner
    logo: string // The logo of the partner
    feeClaimer: TransactionSigner // The wallet that will be able to claim the fee
    payer: TransactionSigner // The wallet that will pay for the transaction
}
```

**Returns**

- `{ instructions }`. Signers: `payer`, `feeClaimer`.

**Example**

```typescript
const { instructions } = await client.partner.createPartnerMetadata({
    name: 'Meteora',
    website: 'https://meteora.ag',
    logo: 'https://launch.meteora.ag',
    feeClaimer: wallet,
    payer: wallet,
})
```

---

### claimPartnerTradingFee

Claims the trading fee for the partner. A partner is the `feeClaimer` in the config key.

**Function**

```typescript
claimPartnerTradingFee(
        params: ClaimPartnerTradingFeeParams
    ): Promise<{ instructions: Instruction[] }>
```

**Parameters**

```typescript
interface ClaimPartnerTradingFeeParams {
    pool: Address // The pool address
    feeClaimer: TransactionSigner // The wallet that will claim the fee
    payer: TransactionSigner // The wallet that will pay for the transaction
    maxBaseAmount: bigint // The maximum base amount to claim (use 0 to not claim base tokens)
    maxQuoteAmount: bigint // The maximum quote amount to claim (use 0 to not claim quote tokens)
    receiver?: Address // The wallet that will receive the tokens. Defaults to feeClaimer
}
```

**Returns**

- `{ instructions }`. Signers: `payer`, `feeClaimer`.

**Example**

```typescript
const { instructions } = await client.partner.claimPartnerTradingFee({
    pool: address('abcdefghijklmnopqrstuvwxyz1234567890'),
    feeClaimer: wallet,
    payer,
    maxBaseAmount: 1000000n,
    maxQuoteAmount: 1000000n,
    receiver: address('receiver1234567890abcdefghijklmnopqrstuvwxyz'),
})
```

**Notes**

- `feeClaimer` signs and must be the config's `feeClaimer`.
- You can indicate maxBaseAmount or maxQuoteAmount to be 0 to not claim Base or Quote tokens respectively.
- It throws on a transfer-hook pool. Use [claimPartnerTradingFee2](#claimpartnertradingfee2).
- With a native SOL quote the fee is unwrapped to `receiver` as SOL, so the receiver does not sign. The fee goes through a temporary wrapped SOL account derived from `feeClaimer`, so `feeClaimer`'s own wrapped SOL account is never touched.

---

### claimPartnerTradingFeeToReceiver

Claims the trading fee for the partner. A partner is the `feeClaimer` in the config key.

**Function**

```typescript
claimPartnerTradingFeeToReceiver(
        params: ClaimPartnerTradingFeeToReceiverParams
    ): Promise<{ instructions: Instruction[] }>
```

**Parameters**

```typescript
interface ClaimPartnerTradingFeeToReceiverParams {
    pool: Address // The pool address
    feeClaimer: TransactionSigner // The wallet that will claim the fee
    payer: TransactionSigner // The wallet that will pay for the transaction
    maxBaseAmount: bigint // The maximum base amount to claim (use 0 to not claim base tokens)
    maxQuoteAmount: bigint // The maximum quote amount to claim (use 0 to not claim quote tokens)
    receiver: Address // The wallet that will receive the tokens
}
```

**Returns**

- `{ instructions }`. Signers: `payer`, `feeClaimer`.

**Example**

```typescript
const { instructions } = await client.partner.claimPartnerTradingFeeToReceiver({
    pool: address('abcdefghijklmnopqrstuvwxyz1234567890'),
    feeClaimer: wallet,
    payer,
    maxBaseAmount: 1000000n,
    maxQuoteAmount: 1000000n,
    receiver: address('receiver1234567890abcdefghijklmnopqrstuvwxyz'),
})
```

**Notes**

- `feeClaimer` signs and must be the config's `feeClaimer`.
- You can indicate maxBaseAmount or maxQuoteAmount to be 0 to not claim Base or Quote tokens respectively.
- Can be used in case the partner is a squad multisig account.
- It throws on a transfer-hook pool. Use [claimPartnerTradingFee2](#claimpartnertradingfee2).
- With a native SOL quote the fee is unwrapped to `receiver` as SOL. The fee goes through a temporary wrapped SOL account derived from `feeClaimer`, so `feeClaimer`'s own wrapped SOL account is never touched.

---

### claimPartnerTradingFee2

Claims partner trading fees from a transfer-hook pool. This is the transfer-hook variant of `claimPartnerTradingFeeToReceiver`.

**Function**

```typescript
claimPartnerTradingFee2(
        params: ClaimPartnerTradingFeeToReceiverParams
    ): Promise<{ instructions: Instruction[] }>
```

**Parameters**

```typescript
interface ClaimPartnerTradingFeeToReceiverParams {
    pool: Address // The pool address
    feeClaimer: TransactionSigner // The partner fee claimer
    payer: TransactionSigner // The wallet that will pay for the transaction
    maxBaseAmount: bigint // The maximum base amount to claim (use 0 to not claim base tokens)
    maxQuoteAmount: bigint // The maximum quote amount to claim (use 0 to not claim quote tokens)
    receiver: Address // The wallet that will receive the tokens
}
```

**Returns**

- `{ instructions }`. Signers: `payer`, `feeClaimer`.

**Example**

```typescript
const { instructions } = await client.partner.claimPartnerTradingFee2({
    pool: poolAddress,
    feeClaimer: partner,
    payer,
    maxBaseAmount: 1000000n,
    maxQuoteAmount: 1000000n,
    receiver: receiver.address,
})
```

**Notes**

- Use this function for transfer-hook pools so the transfer-hook remaining accounts are included in the claim instruction.
- `feeClaimer` signs and must be the config's `feeClaimer`.
- A native SOL quote is handled as in [claimPartnerTradingFeeToReceiver](#claimpartnertradingfeetoreceiver).
- You can set `maxBaseAmount` or `maxQuoteAmount` to 0 to skip claiming that token.

---

### partnerWithdrawSurplus

Withdraws the partner's surplus from the pool.

**Function**

```typescript
partnerWithdrawSurplus(
        params: PartnerWithdrawSurplusParams
    ): Promise<{ instructions: Instruction[] }>
```

**Parameters**

```typescript
interface PartnerWithdrawSurplusParams {
    feeClaimer: TransactionSigner // The wallet that will claim the fee
    pool: Address // The pool address
}
```

**Returns**

- `{ instructions }`. Signer: `feeClaimer`.

**Example**

```typescript
const { instructions } = await client.partner.partnerWithdrawSurplus({
    feeClaimer: wallet,
    pool: address('abcdefghijklmnopqrstuvwxyz1234567890'),
})
```

**Notes**

- `feeClaimer` signs and must be the config's `feeClaimer`.

---

### partnerWithdrawMigrationFee

Withdraws the partner's migration fee from the pool.

**Function**

```typescript
partnerWithdrawMigrationFee(
        params: WithdrawMigrationFeeParams
    ): Promise<{ instructions: Instruction[] }>
```

**Parameters**

```typescript
interface WithdrawMigrationFeeParams {
    pool: Address // The pool address
    sender: TransactionSigner // The wallet that will claim the fee
}
```

**Returns**

- `{ instructions }`. Signer: `sender`.

**Example**

```typescript
const { instructions } = await client.partner.partnerWithdrawMigrationFee({
    pool: address('abcdefghijklmnopqrstuvwxyz1234567890'),
    sender: wallet,
})
```

**Notes**

- The sender of the pool must be the same as the partner (`feeClaimer`) in the config key.

---

### claimPartnerPoolCreationFee

Claims the partner's pool creation fee from the pool. (The pool creation fee is paid by the user)

**Function**

```typescript
claimPartnerPoolCreationFee(
        params: ClaimPartnerPoolCreationFeeParams
    ): Promise<{ instructions: Instruction[] }>
```

**Parameters**

```typescript
interface ClaimPartnerPoolCreationFeeParams {
    pool: Address // The pool address
    feeClaimer: TransactionSigner // The config's feeClaimer
    feeReceiver: Address // The wallet that will claim the fee
}
```

**Returns**

- `{ instructions }`. Signer: `feeClaimer`.

**Example**

```typescript
const { instructions } = await client.partner.claimPartnerPoolCreationFee({
    pool: address('abcdefghijklmnopqrstuvwxyz1234567890'),
    feeClaimer: wallet,
    feeReceiver: wallet.address,
})
```

**Notes**

- The signer of the transaction must be the same as the feeClaimer in the `pool`'s config.

---

## Build Curve Functions

### buildCurve

Builds a new constant product curve. This function does the math for you to create a curve structure based on percentage of supply on migration and migration quote threshold.

**Function**

```typescript
function buildCurve(params: BuildCurveParams): ConfigParameters
```

**Parameters**

All `buildCurve*` functions share the same base parameters (`BuildCurveBaseParams`), organized into nested groups:

```typescript
interface BuildCurveParams {
    // Token configuration
    token: {
        tokenType: TokenType // 0: SPLToken, 1: Token2022
        tokenBaseDecimal: TokenDecimal // 6, 7, 8, or 9
        tokenQuoteDecimal: number // The quote mint decimals, for example 9 for SOL or 5 for BONK
        tokenAuthorityOption: TokenAuthorityOption // 0: CreatorUpdateAuthority, 1: Immutable, 2: PartnerUpdateAuthority, 3: CreatorUpdateAndMintAuthority, 4: PartnerUpdateAndMintAuthority. Becomes `tokenUpdateAuthority` in the config; 3 and 4 are rejected unless the config is a transfer-hook config
        totalTokenSupply: number // The total token supply
        leftover: number // The leftover amount that can be withdrawn by leftover receiver
    }
    // Fee configuration
    fee: {
        baseFeeParams: BaseFeeParams // Either FeeScheduler or RateLimiter (see below)
        dynamicFeeEnabled: boolean // Whether dynamic fee is enabled
        collectFeeMode: CollectFeeMode // 0: QuoteToken, 1: OutputToken
        creatorTradingFeePercentage: number // The percentage of the trading fee allocated to the creator
        poolCreationFee: number // The pool creation fee paid by the token pool creator (in SOL)
        enableFirstSwapWithMinFee: boolean // Enable only when bundling swap with create pool instruction
    }
    // Migration configuration
    migration: {
        migrationOption: MigrationOption // 1: DAMM V2. DAMM V1 (0) is deprecated for new configs
        migrationFeeOption: MigrationFeeOption // 0-5: Fixed fee options, 6: Customizable (DAMM V2 only)
        migrationFee: {
            feePercentage: number // Percentage of fee taken from migration quote threshold (0-99)
            creatorFeePercentage: number // Fee share percentage for the creator from the migration fee (0-100)
        }
        migratedPoolFee?: {
            // Optional. Configure only for DAMM V2 migration.
            collectFeeMode: MigratedCollectFeeMode // 0: QuoteToken, 1: OutputToken, 2: Compounding
            dynamicFee: DammV2DynamicFeeMode // 0: Disabled, 1: Enabled
            poolFeeBps: number // The pool fee in basis points. Required when migrationFeeOption is Customizable
            compoundingFeeBps?: number // 0 to 10_000 when collectFeeMode = 2 (Compounding). 0 collects the trading fee in the quote token. Otherwise must be 0
            baseFeeMode?: DammV2BaseFeeMode // 0: FeeTimeSchedulerLinear, 1: FeeTimeSchedulerExponential, 3: FeeMarketCapSchedulerLinear, 4: FeeMarketCapSchedulerExponential
            marketCapFeeSchedulerParams?: {
                // Configure for market cap-based fee scheduling
                endingBaseFeeBps: number // The ending base fee in basis points (must be < poolFeeBps)
                numberOfPeriod: number // The number of periods
                priceMultiple: number // Target spot-price multiple from the initial price
                schedulerExpirationDuration: number // The scheduler expiration duration in seconds
            }
        }
    }
    // Liquidity distribution for the graduated pool
    liquidityDistribution: {
        partnerLiquidityPercentage: number // Partner LP percentage (0-100)
        partnerPermanentLockedLiquidityPercentage: number // Partner permanent locked LP percentage (0-100)
        partnerLiquidityVestingInfoParams?: {
            // Optional partner liquidity vesting (DAMM V2 only)
            vestingPercentage: number
            bpsPerPeriod: number
            numberOfPeriods: number
            cliffDurationFromMigrationTime: number
            totalDuration: number
        }
        creatorLiquidityPercentage: number // Creator LP percentage (0-100)
        creatorPermanentLockedLiquidityPercentage: number // Creator permanent locked LP percentage (0-100)
        creatorLiquidityVestingInfoParams?: {
            // Optional creator liquidity vesting (DAMM V2 only)
            vestingPercentage: number
            bpsPerPeriod: number
            numberOfPeriods: number
            cliffDurationFromMigrationTime: number
            totalDuration: number
        }
    }
    // Locked vesting configuration (set all to 0 for no vesting)
    lockedVesting: {
        totalLockedVestingAmount: number // The total locked vesting amount
        numberOfVestingPeriod: number // The number of vesting periods
        cliffUnlockAmount: number // Tokens unlocked when vesting starts
        totalVestingDuration: number // Total vesting duration in seconds
        cliffDurationFromMigrationTime: number // Wait time before vesting starts in seconds
    }
    activationType: ActivationType // 0: Slot, 1: Timestamp
    // buildCurve-specific parameters:
    percentageSupplyOnMigration: number // The percentage of the supply that will be migrated
    migrationQuoteThreshold: number // The quote threshold for migration (in quote token units)
}
```

**BaseFeeParams** (used by all `buildCurve*` functions):

```typescript
// Either FeeSchedulerLinear/FeeSchedulerExponential mode:
type BaseFeeParams =
    | {
          baseFeeMode:
              | BaseFeeMode.FeeSchedulerLinear
              | BaseFeeMode.FeeSchedulerExponential
          feeSchedulerParam: {
              startingFeeBps: number // The starting fee in basis points
              endingFeeBps: number // The ending fee in basis points
              numberOfPeriod: number // The number of periods
              totalDuration: number // The total duration of the fee scheduler
          }
      }
    // OR RateLimiter mode (deprecated for new configs; existing pools can still be quoted):
    | {
          baseFeeMode: BaseFeeMode.RateLimiter
          rateLimiterParam: {
              baseFeeBps: number // The base fee in basis points
              feeIncrementBps: number // The fee increment in basis points
              referenceAmount: number // The reference amount for rate limiting
              maxLimiterDuration: number // The maximum duration for rate limiting
          }
      }
```

**Returns**

- A `ConfigParameters` object that can be spread into `createConfig`.

**Example**

```typescript
// Example 1: Simple fixed fee option (no custom migrated pool fee needed)
const curveConfig = buildCurve({
    token: {
        tokenType: TokenType.SPLToken,
        tokenBaseDecimal: TokenDecimal.SIX,
        tokenQuoteDecimal: TokenDecimal.NINE,
        tokenAuthorityOption: TokenAuthorityOption.Immutable,
        totalTokenSupply: 1_000_000_000,
        leftover: 0,
    },
    fee: {
        baseFeeParams: {
            baseFeeMode: BaseFeeMode.FeeSchedulerLinear,
            feeSchedulerParam: {
                startingFeeBps: 500,
                endingFeeBps: 100,
                numberOfPeriod: 10,
                totalDuration: 3600,
            },
        },
        dynamicFeeEnabled: true,
        collectFeeMode: CollectFeeMode.QuoteToken,
        creatorTradingFeePercentage: 0,
        poolCreationFee: 0,
        enableFirstSwapWithMinFee: false,
    },
    migration: {
        migrationOption: MigrationOption.MET_DAMM_V2,
        migrationFeeOption: MigrationFeeOption.FixedBps100,
        migrationFee: { feePercentage: 0, creatorFeePercentage: 0 },
    },
    liquidityDistribution: {
        partnerLiquidityPercentage: 0,
        partnerPermanentLockedLiquidityPercentage: 100,
        creatorLiquidityPercentage: 0,
        creatorPermanentLockedLiquidityPercentage: 0,
    },
    lockedVesting: {
        totalLockedVestingAmount: 0,
        numberOfVestingPeriod: 0,
        cliffUnlockAmount: 0,
        totalVestingDuration: 0,
        cliffDurationFromMigrationTime: 0,
    },
    activationType: ActivationType.Timestamp,
    percentageSupplyOnMigration: 25,
    migrationQuoteThreshold: 1,
})

// Example 2: Customizable with market cap fee scheduler
const curveConfigWithScheduler = buildCurve({
    token: {
        tokenType: TokenType.Token2022,
        tokenBaseDecimal: TokenDecimal.SIX,
        tokenQuoteDecimal: TokenDecimal.NINE,
        tokenAuthorityOption: TokenAuthorityOption.Immutable,
        totalTokenSupply: 1_000_000_000,
        leftover: 0,
    },
    fee: {
        baseFeeParams: {
            baseFeeMode: BaseFeeMode.FeeSchedulerLinear,
            feeSchedulerParam: {
                startingFeeBps: 500,
                endingFeeBps: 100,
                numberOfPeriod: 10,
                totalDuration: 3600,
            },
        },
        dynamicFeeEnabled: true,
        collectFeeMode: CollectFeeMode.QuoteToken,
        creatorTradingFeePercentage: 0,
        poolCreationFee: 0,
        enableFirstSwapWithMinFee: true,
    },
    migration: {
        migrationOption: MigrationOption.MET_DAMM_V2,
        migrationFeeOption: MigrationFeeOption.Customizable, // Required with marketCapFeeSchedulerParams
        migrationFee: { feePercentage: 0, creatorFeePercentage: 0 },
        migratedPoolFee: {
            collectFeeMode: MigratedCollectFeeMode.QuoteToken,
            dynamicFee: DammV2DynamicFeeMode.Enabled,
            poolFeeBps: 120,
            baseFeeMode: DammV2BaseFeeMode.FeeMarketCapSchedulerLinear,
            marketCapFeeSchedulerParams: {
                endingBaseFeeBps: 25, // Must be less than poolFeeBps (120)
                numberOfPeriod: 100,
                priceMultiple: 1000,
                schedulerExpirationDuration: 1000000,
            },
        },
    },
    liquidityDistribution: {
        partnerLiquidityPercentage: 55,
        partnerPermanentLockedLiquidityPercentage: 0,
        creatorLiquidityPercentage: 0,
        creatorPermanentLockedLiquidityPercentage: 0,
        partnerLiquidityVestingInfoParams: {
            vestingPercentage: 30,
            bpsPerPeriod: 1000,
            cliffDurationFromMigrationTime: 86400,
            numberOfPeriods: 10,
            totalDuration: 100,
        },
        creatorLiquidityVestingInfoParams: {
            vestingPercentage: 15,
            bpsPerPeriod: 1,
            cliffDurationFromMigrationTime: 86400,
            numberOfPeriods: 10000,
            totalDuration: 333333,
        },
    },
    lockedVesting: {
        totalLockedVestingAmount: 1000000,
        numberOfVestingPeriod: 10,
        cliffUnlockAmount: 0,
        totalVestingDuration: 10000,
        cliffDurationFromMigrationTime: 0,
    },
    activationType: ActivationType.Timestamp,
    percentageSupplyOnMigration: 10,
    migrationQuoteThreshold: 300,
})

// Use the curve config in createConfig
const { instructions } = await client.partner.createConfig({
    config: configKeypair,
    feeClaimer: wallet.address,
    leftoverReceiver: wallet.address,
    payer: wallet,
    quoteMint: NATIVE_MINT,
    ...curveConfig,
})
```

**Notes**

- If `dynamicFeeEnabled` is true, the dynamic fee will be enabled and capped at 20% of minimum base fee.
- `lockedVesting.totalVestingDuration` and `lockedVesting.cliffDurationFromMigrationTime` are calculated in terms of seconds.
- `feeSchedulerParam.totalDuration` is in slots when `activationType` is `ActivationType.Slot` and in seconds when it is `ActivationType.Timestamp`.
- **Migration Fee Option behavior:**
    - **Fixed options (0-5):** Uses the default migrated pool fee parameters. `collectFeeMode`, `dynamicFee`, `poolFeeBps` and `compoundingFeeBps` in `migratedPoolFee` are ignored. A `baseFeeMode` other than `FeeTimeSchedulerLinear` or any `marketCapFeeSchedulerParams` throws.
    - **Customizable (6):** Uses your `migratedPoolFee` values. `poolFeeBps` is required and the builder throws without it. `compoundingFeeBps` defaults to `0`.
- When using `marketCapFeeSchedulerParams`, `migrationFeeOption` must be `Customizable` (6). The builder does not change it and throws with a fixed option.
- When using `marketCapFeeSchedulerParams`:
    - `baseFeeMode` must be `DammV2BaseFeeMode.FeeMarketCapSchedulerLinear` (3) or `FeeMarketCapSchedulerExponential` (4).
    - `endingBaseFeeBps` must be strictly less than `migratedPoolFee.poolFeeBps`, which is the starting fee of the scheduler.
    - `priceMultiple` is required and must be greater than 1.
    - The SDK derives on-chain `sqrtPriceStepBps` from `priceMultiple` and `numberOfPeriod` as `floor((sqrt(priceMultiple) - 1) * 10_000 / numberOfPeriod)`. The program stores it as a u16, so it must be at most 65535: `priceMultiple: 1000` needs at least 5 periods.
    - `poolFeeBps` must be from 10 to 1000.
- If `migratedPoolFee.collectFeeMode = MigratedCollectFeeMode.Compounding` (2), `compoundingFeeBps` must be `>= 0` and `<= 10_000`. `0` collects the trading fee in the quote token. Otherwise `compoundingFeeBps` must be `0`.
- `MigrationOption.MET_DAMM` (DAMM V1) is rejected for new configs; the builder throws.

---

### buildCurveWithMarketCap

Builds a new constant product curve with customisable parameters based on market cap. This function does the math for you to create a curve structure based on initial market cap and migration market cap.

**Function**

```typescript
function buildCurveWithMarketCap(
    params: BuildCurveWithMarketCapParams
): ConfigParameters
```

**Parameters**

```typescript
interface BuildCurveWithMarketCapParams {
    // Inherits all fields from BuildCurveBaseParams (token, fee, migration, liquidityDistribution, lockedVesting, activationType)
    // See buildCurve for the full BuildCurveBaseParams definition.
    token: TokenConfig
    fee: FeeConfig
    migration: MigrationConfig
    liquidityDistribution: LiquidityDistributionConfig
    lockedVesting: LockedVestingParams
    activationType: ActivationType
    // buildCurveWithMarketCap-specific parameters:
    initialMarketCap: number // The initial market cap that your token will start with
    migrationMarketCap: number // The migration market cap that your token will be at migration
}
```

**Returns**

- A `ConfigParameters` object.

**Example**

```typescript
const curveConfig = buildCurveWithMarketCap({
    token: {
        tokenType: TokenType.Token2022,
        tokenBaseDecimal: TokenDecimal.SIX,
        tokenQuoteDecimal: TokenDecimal.NINE,
        tokenAuthorityOption: TokenAuthorityOption.Immutable,
        totalTokenSupply: 1_000_000_000,
        leftover: 0,
    },
    fee: {
        baseFeeParams: {
            baseFeeMode: BaseFeeMode.FeeSchedulerLinear,
            feeSchedulerParam: {
                startingFeeBps: 120,
                endingFeeBps: 120,
                numberOfPeriod: 0,
                totalDuration: 0,
            },
        },
        dynamicFeeEnabled: true,
        collectFeeMode: CollectFeeMode.QuoteToken,
        creatorTradingFeePercentage: 0,
        poolCreationFee: 0,
        enableFirstSwapWithMinFee: true,
    },
    migration: {
        migrationOption: MigrationOption.MET_DAMM_V2,
        migrationFeeOption: MigrationFeeOption.Customizable,
        migrationFee: { feePercentage: 0, creatorFeePercentage: 0 },
        migratedPoolFee: {
            collectFeeMode: MigratedCollectFeeMode.QuoteToken,
            dynamicFee: DammV2DynamicFeeMode.Enabled,
            poolFeeBps: 120,
        },
    },
    liquidityDistribution: {
        partnerLiquidityPercentage: 55,
        partnerPermanentLockedLiquidityPercentage: 0,
        creatorLiquidityPercentage: 0,
        creatorPermanentLockedLiquidityPercentage: 0,
        partnerLiquidityVestingInfoParams: {
            vestingPercentage: 30,
            bpsPerPeriod: 1000,
            cliffDurationFromMigrationTime: 86400,
            numberOfPeriods: 10,
            totalDuration: 100,
        },
        creatorLiquidityVestingInfoParams: {
            vestingPercentage: 15,
            bpsPerPeriod: 1,
            cliffDurationFromMigrationTime: 86400,
            numberOfPeriods: 10000,
            totalDuration: 333333,
        },
    },
    lockedVesting: {
        totalLockedVestingAmount: 1000000,
        numberOfVestingPeriod: 10,
        cliffUnlockAmount: 0,
        totalVestingDuration: 10000,
        cliffDurationFromMigrationTime: 0,
    },
    activationType: ActivationType.Timestamp,
    initialMarketCap: 100,
    migrationMarketCap: 3000,
})

const { instructions } = await client.partner.createConfig({
    config: configKeypair,
    feeClaimer: wallet.address,
    leftoverReceiver: wallet.address,
    payer: wallet,
    quoteMint: NATIVE_MINT,
    ...curveConfig,
})
```

**Notes**

- If `dynamicFeeEnabled` is true, the dynamic fee will be enabled and capped at 20% of minimum base fee.
- `lockedVesting.totalVestingDuration` and `lockedVesting.cliffDurationFromMigrationTime` are in seconds.
- `feeSchedulerParam.totalDuration` is in the unit of your `activationType`: slots (about 200 ms each) for `ActivationType.Slot`, seconds for `ActivationType.Timestamp`.
- See [buildCurve](#buildcurve) notes for details on migration fee option behavior and `marketCapFeeSchedulerParams` constraints.

---

### buildCurveWithTwoSegments

Builds a new constant product curve with two segments. This function does the math for you to create a curve structure based on initial market cap, migration market cap and percentage of supply on migration.

**Function**

```typescript
function buildCurveWithTwoSegments(
    params: BuildCurveWithTwoSegmentsParams
): ConfigParameters
```

**Parameters**

```typescript
interface BuildCurveWithTwoSegmentsParams {
    // Inherits all fields from BuildCurveBaseParams (token, fee, migration, liquidityDistribution, lockedVesting, activationType)
    // See buildCurve for the full BuildCurveBaseParams definition.
    token: TokenConfig
    fee: FeeConfig
    migration: MigrationConfig
    liquidityDistribution: LiquidityDistributionConfig
    lockedVesting: LockedVestingParams
    activationType: ActivationType
    // buildCurveWithTwoSegments-specific parameters:
    initialMarketCap: number // The initial market cap that your token will start with
    migrationMarketCap: number // The migration market cap that your token will be at migration
    percentageSupplyOnMigration: number // The percentage of the supply that will be migrated
}
```

**Returns**

- A `ConfigParameters` object.

**Example**

```typescript
const curveConfig = buildCurveWithTwoSegments({
    token: {
        tokenType: TokenType.Token2022,
        tokenBaseDecimal: TokenDecimal.SIX,
        tokenQuoteDecimal: TokenDecimal.NINE,
        tokenAuthorityOption: TokenAuthorityOption.Immutable,
        totalTokenSupply: 1_000_000_000,
        leftover: 1000,
    },
    fee: {
        baseFeeParams: {
            baseFeeMode: BaseFeeMode.FeeSchedulerLinear,
            feeSchedulerParam: {
                startingFeeBps: 120,
                endingFeeBps: 120,
                numberOfPeriod: 0,
                totalDuration: 0,
            },
        },
        dynamicFeeEnabled: true,
        collectFeeMode: CollectFeeMode.QuoteToken,
        creatorTradingFeePercentage: 0,
        poolCreationFee: 0,
        enableFirstSwapWithMinFee: true,
    },
    migration: {
        migrationOption: MigrationOption.MET_DAMM_V2,
        migrationFeeOption: MigrationFeeOption.Customizable,
        migrationFee: { feePercentage: 0, creatorFeePercentage: 0 },
        migratedPoolFee: {
            collectFeeMode: MigratedCollectFeeMode.QuoteToken,
            dynamicFee: DammV2DynamicFeeMode.Enabled,
            poolFeeBps: 120,
        },
    },
    liquidityDistribution: {
        partnerLiquidityPercentage: 50,
        partnerPermanentLockedLiquidityPercentage: 50,
        creatorLiquidityPercentage: 0,
        creatorPermanentLockedLiquidityPercentage: 0,
    },
    lockedVesting: {
        totalLockedVestingAmount: 0,
        numberOfVestingPeriod: 0,
        cliffUnlockAmount: 0,
        totalVestingDuration: 0,
        cliffDurationFromMigrationTime: 0,
    },
    activationType: ActivationType.Timestamp,
    initialMarketCap: 5000,
    migrationMarketCap: 1000000,
    percentageSupplyOnMigration: 10,
})

const { instructions } = await client.partner.createConfig({
    config: configKeypair,
    feeClaimer: wallet.address,
    leftoverReceiver: wallet.address,
    payer: wallet,
    quoteMint: NATIVE_MINT,
    ...curveConfig,
})
```

**Notes**

- If `dynamicFeeEnabled` is true, the dynamic fee will be enabled and capped at 20% of minimum base fee.
- `lockedVesting.totalVestingDuration` and `lockedVesting.cliffDurationFromMigrationTime` are in seconds.
- `feeSchedulerParam.totalDuration` is in the unit of your `activationType`: slots (about 200 ms each) for `ActivationType.Slot`, seconds for `ActivationType.Timestamp`.
- See [buildCurve](#buildcurve) notes for details on migration fee option behavior and `marketCapFeeSchedulerParams` constraints.

---

### buildCurveWithMidPrice

Builds a custom constant product curve with a mid price. This will create a two segment curve with a start price -> mid price, and a mid price -> migration price.

**Function**

```typescript
function buildCurveWithMidPrice(
    params: BuildCurveWithMidPriceParams
): ConfigParameters
```

**Parameters**

```typescript
interface BuildCurveWithMidPriceParams {
    // Inherits all fields from BuildCurveBaseParams (token, fee, migration, liquidityDistribution, lockedVesting, activationType)
    // See buildCurve for the full BuildCurveBaseParams definition.
    token: TokenConfig
    fee: FeeConfig
    migration: MigrationConfig
    liquidityDistribution: LiquidityDistributionConfig
    lockedVesting: LockedVestingParams
    activationType: ActivationType
    // buildCurveWithMidPrice-specific parameters:
    initialMarketCap: number // The initial market cap
    migrationMarketCap: number // The migration market cap
    midPrice: number // The mid price where the curve segments
    percentageSupplyOnMigration: number // The percentage of the supply that will be migrated
}
```

**Returns**

- A `ConfigParameters` object.

**Example**

```typescript
const curveConfig = buildCurveWithMidPrice({
    token: {
        tokenType: TokenType.Token2022,
        tokenBaseDecimal: TokenDecimal.SIX,
        tokenQuoteDecimal: TokenDecimal.NINE,
        tokenAuthorityOption: TokenAuthorityOption.Immutable,
        totalTokenSupply: 1_000_000_000,
        leftover: 1000,
    },
    fee: {
        baseFeeParams: {
            baseFeeMode: BaseFeeMode.FeeSchedulerLinear,
            feeSchedulerParam: {
                startingFeeBps: 120,
                endingFeeBps: 120,
                numberOfPeriod: 0,
                totalDuration: 0,
            },
        },
        dynamicFeeEnabled: true,
        collectFeeMode: CollectFeeMode.QuoteToken,
        creatorTradingFeePercentage: 0,
        poolCreationFee: 0,
        enableFirstSwapWithMinFee: true,
    },
    migration: {
        migrationOption: MigrationOption.MET_DAMM_V2,
        migrationFeeOption: MigrationFeeOption.Customizable,
        migrationFee: { feePercentage: 0, creatorFeePercentage: 0 },
        migratedPoolFee: {
            collectFeeMode: MigratedCollectFeeMode.QuoteToken,
            dynamicFee: DammV2DynamicFeeMode.Enabled,
            poolFeeBps: 120,
        },
    },
    liquidityDistribution: {
        partnerLiquidityPercentage: 50,
        partnerPermanentLockedLiquidityPercentage: 50,
        creatorLiquidityPercentage: 0,
        creatorPermanentLockedLiquidityPercentage: 0,
    },
    lockedVesting: {
        totalLockedVestingAmount: 0,
        numberOfVestingPeriod: 0,
        cliffUnlockAmount: 0,
        totalVestingDuration: 0,
        cliffDurationFromMigrationTime: 0,
    },
    activationType: ActivationType.Timestamp,
    initialMarketCap: 5000,
    migrationMarketCap: 1000000,
    midPrice: 0.0001,
    percentageSupplyOnMigration: 20,
})

const { instructions } = await client.partner.createConfig({
    config: configKeypair,
    feeClaimer: wallet.address,
    leftoverReceiver: wallet.address,
    payer: wallet,
    quoteMint: NATIVE_MINT,
    ...curveConfig,
})
```

**Notes**

- What does mid price do?
    - The `midPrice` is the price at which the curve will be segmented into two parts between the start price and the migration price. A `midPrice` at or outside those two prices throws.
- If `dynamicFeeEnabled` is true, the dynamic fee will be enabled and capped at 20% of minimum base fee.
- `lockedVesting.totalVestingDuration` and `lockedVesting.cliffDurationFromMigrationTime` are in seconds.
- `feeSchedulerParam.totalDuration` is in the unit of your `activationType`: slots (about 200 ms each) for `ActivationType.Slot`, seconds for `ActivationType.Timestamp`.
- See [buildCurve](#buildcurve) notes for details on migration fee option behavior and `marketCapFeeSchedulerParams` constraints.

---

### buildCurveWithLiquidityWeights

Builds a super customizable constant product curve graph configuration based on different liquidity weights. This function does the math for you to create a curve structure based on initial market cap, migration market cap and liquidity weights.

**Function**

```typescript
function buildCurveWithLiquidityWeights(
    params: BuildCurveWithLiquidityWeightsParams
): ConfigParameters
```

**Parameters**

```typescript
interface BuildCurveWithLiquidityWeightsParams {
    // Inherits all fields from BuildCurveBaseParams (token, fee, migration, liquidityDistribution, lockedVesting, activationType)
    // See buildCurve for the full BuildCurveBaseParams definition.
    token: TokenConfig
    fee: FeeConfig
    migration: MigrationConfig
    liquidityDistribution: LiquidityDistributionConfig
    lockedVesting: LockedVestingParams
    activationType: ActivationType
    // buildCurveWithLiquidityWeights-specific parameters:
    initialMarketCap: number // The initial market cap
    migrationMarketCap: number // The migration market cap
    liquidityWeights: number[] // The liquidity weights, one for each of the 16 segments (exactly 16 entries)
}
```

**Returns**

- A `ConfigParameters` object.

**Example**

```typescript
let liquidityWeights: number[] = []
for (let i = 0; i < 16; i++) {
    liquidityWeights[i] = new Decimal(1.2).pow(new Decimal(i)).toNumber()
}

const curveConfig = buildCurveWithLiquidityWeights({
    token: {
        tokenType: TokenType.Token2022,
        tokenBaseDecimal: TokenDecimal.SIX,
        tokenQuoteDecimal: TokenDecimal.NINE,
        tokenAuthorityOption: TokenAuthorityOption.Immutable,
        totalTokenSupply: 1_000_000_000,
        leftover: 1000,
    },
    fee: {
        baseFeeParams: {
            baseFeeMode: BaseFeeMode.FeeSchedulerLinear,
            feeSchedulerParam: {
                startingFeeBps: 120,
                endingFeeBps: 120,
                numberOfPeriod: 0,
                totalDuration: 0,
            },
        },
        dynamicFeeEnabled: true,
        collectFeeMode: CollectFeeMode.QuoteToken,
        creatorTradingFeePercentage: 0,
        poolCreationFee: 0,
        enableFirstSwapWithMinFee: true,
    },
    migration: {
        migrationOption: MigrationOption.MET_DAMM_V2,
        migrationFeeOption: MigrationFeeOption.Customizable,
        migrationFee: { feePercentage: 0, creatorFeePercentage: 0 },
        migratedPoolFee: {
            collectFeeMode: MigratedCollectFeeMode.QuoteToken,
            dynamicFee: DammV2DynamicFeeMode.Enabled,
            poolFeeBps: 120,
        },
    },
    liquidityDistribution: {
        partnerLiquidityPercentage: 50,
        partnerPermanentLockedLiquidityPercentage: 50,
        creatorLiquidityPercentage: 0,
        creatorPermanentLockedLiquidityPercentage: 0,
    },
    lockedVesting: {
        totalLockedVestingAmount: 0,
        numberOfVestingPeriod: 0,
        cliffUnlockAmount: 0,
        totalVestingDuration: 0,
        cliffDurationFromMigrationTime: 0,
    },
    activationType: ActivationType.Timestamp,
    initialMarketCap: 5000,
    migrationMarketCap: 1000000,
    liquidityWeights,
})

const { instructions } = await client.partner.createConfig({
    config: configKeypair,
    feeClaimer: wallet.address,
    leftoverReceiver: wallet.address,
    payer: wallet,
    quoteMint: NATIVE_MINT,
    ...curveConfig,
})
```

**Notes**

- What does liquidity weights do?
    - The `liquidityWeights` is an array of numbers that determines how liquidity is distributed across the curve's price ranges.
    - `liquidityWeights` must have exactly `16` entries; the builder throws otherwise.
    - Each element in the array represents the liquidity weight for a specific curve segment (total `16` curve segments).
    - For each segment of the curve, the liquidity is scaled by liquidityWeights[i] (where `i` is the liquidityWeight index).
    - This means that as you move along the curve (from lower to higher price ranges), the liquidity in each curve segment can be controlled.
- Effects of changing liquidity weights
    1. `All liquidityWeights[i] === 1`: All segments have the same liquidity. The curve is linear.
    2. `liquidityWeights[i] < liquidityWeights[i+1]`: Lower liquidity at lower prices. Price moves more at lower prices and less at higher prices.
    3. `liquidityWeights[i] > liquidityWeights[i+1]`: Higher liquidity at lower prices. Price moves less at lower prices and more at higher prices.
- If `dynamicFeeEnabled` is true, the dynamic fee will be enabled and capped at 20% of minimum base fee.
- `lockedVesting.totalVestingDuration` and `lockedVesting.cliffDurationFromMigrationTime` are in seconds.
- `feeSchedulerParam.totalDuration` is in the unit of your `activationType`: slots (about 200 ms each) for `ActivationType.Slot`, seconds for `ActivationType.Timestamp`.
- See [buildCurve](#buildcurve) notes for details on migration fee option behavior and `marketCapFeeSchedulerParams` constraints.

---

### buildCurveWithCustomSqrtPrices

Builds a super customizable constant product curve graph configuration based on custom sqrt prices. This function does the math for you to create a curve structure based on custom sqrt prices and optional liquidity weights.

**Function**

```typescript
function buildCurveWithCustomSqrtPrices(
    params: BuildCurveWithCustomSqrtPricesParams
): ConfigParameters
```

**Parameters**

```typescript
interface BuildCurveWithCustomSqrtPricesParams {
    // Inherits all fields from BuildCurveBaseParams (token, fee, migration, liquidityDistribution, lockedVesting, activationType)
    // See buildCurve for the full BuildCurveBaseParams definition.
    token: TokenConfig
    fee: FeeConfig
    migration: MigrationConfig
    liquidityDistribution: LiquidityDistributionConfig
    lockedVesting: LockedVestingParams
    activationType: ActivationType
    // buildCurveWithCustomSqrtPrices-specific parameters:
    sqrtPrices: bigint[] // Array of custom sqrt prices (must be in ascending order, min 2 elements)
    liquidityWeights?: number[] // Optional weights for each segment. Length must be sqrtPrices.length - 1. If not provided, liquidity is distributed evenly.
}
```

**Returns**

- A `ConfigParameters` object.

**Example**

```typescript
const customPrices = [0.000001, 0.00000105, 0.000002, 0.001]
const tokenBaseDecimal = TokenDecimal.SIX
const tokenQuoteDecimal = TokenDecimal.SIX

// convert prices to sqrtPrices
const sqrtPrices = createSqrtPrices(
    customPrices,
    tokenBaseDecimal,
    tokenQuoteDecimal
)

// define custom liquidity weights for custom segments (optional)
// length must be sqrtPrices.length - 1, or leave undefined for even distribution
const liquidityWeights = [2, 1, 1]

const curveConfig = buildCurveWithCustomSqrtPrices({
    token: {
        tokenType: TokenType.Token2022,
        tokenBaseDecimal: TokenDecimal.SIX,
        tokenQuoteDecimal: TokenDecimal.SIX,
        tokenAuthorityOption: TokenAuthorityOption.Immutable,
        totalTokenSupply: 1_000_000_000,
        leftover: 1000,
    },
    fee: {
        baseFeeParams: {
            baseFeeMode: BaseFeeMode.FeeSchedulerLinear,
            feeSchedulerParam: {
                startingFeeBps: 120,
                endingFeeBps: 120,
                numberOfPeriod: 0,
                totalDuration: 0,
            },
        },
        dynamicFeeEnabled: true,
        collectFeeMode: CollectFeeMode.QuoteToken,
        creatorTradingFeePercentage: 0,
        poolCreationFee: 0,
        enableFirstSwapWithMinFee: true,
    },
    migration: {
        migrationOption: MigrationOption.MET_DAMM_V2,
        migrationFeeOption: MigrationFeeOption.Customizable,
        migrationFee: { feePercentage: 0, creatorFeePercentage: 0 },
        migratedPoolFee: {
            collectFeeMode: MigratedCollectFeeMode.QuoteToken,
            dynamicFee: DammV2DynamicFeeMode.Enabled,
            poolFeeBps: 120,
        },
    },
    liquidityDistribution: {
        partnerLiquidityPercentage: 50,
        partnerPermanentLockedLiquidityPercentage: 50,
        creatorLiquidityPercentage: 0,
        creatorPermanentLockedLiquidityPercentage: 0,
    },
    lockedVesting: {
        totalLockedVestingAmount: 0,
        numberOfVestingPeriod: 0,
        cliffUnlockAmount: 0,
        totalVestingDuration: 0,
        cliffDurationFromMigrationTime: 0,
    },
    activationType: ActivationType.Timestamp,
    sqrtPrices,
    liquidityWeights,
})

const { instructions } = await client.partner.createConfig({
    config: configKeypair,
    feeClaimer: wallet.address,
    leftoverReceiver: wallet.address,
    payer: wallet,
    quoteMint: NATIVE_MINT,
    ...curveConfig,
})
```

**Notes**

- What does sqrt prices do?
    - The `sqrtPrices` is an array of bigint values representing the sqrt prices of the curve segments.
    - The length of the `sqrtPrices` array must be at least 2.
    - The first price will be the starting price (pMin) and the last price will be the migration price (pMax).
    - The prices must be in ascending order.
    - Use `createSqrtPrices()` helper to convert regular prices to sqrt prices.
- What does liquidity weights do?
    - The `liquidityWeights` is an array of numbers that determines how liquidity is distributed across the curve's price ranges.
    - The curve has at most `16` segments, so `sqrtPrices` has at most 17 elements.
    - Each element in the array represents the liquidity weight for a specific curve segment.
    - If not provided, liquidity is distributed evenly across all segments.
    - The length of the `liquidityWeights` array must be `sqrtPrices.length - 1`.
- Effects of changing liquidity weights
    1. `All liquidityWeights[i] === 1`: All segments have the same liquidity. The curve is linear.
    2. `liquidityWeights[i] < liquidityWeights[i+1]`: Lower liquidity at lower prices. Price moves more at lower prices and less at higher prices.
    3. `liquidityWeights[i] > liquidityWeights[i+1]`: Higher liquidity at lower prices. Price moves less at lower prices and more at higher prices.
- If `dynamicFeeEnabled` is true, the dynamic fee will be enabled and capped at 20% of minimum base fee.
- `lockedVesting.totalVestingDuration` and `lockedVesting.cliffDurationFromMigrationTime` are in seconds.
- `feeSchedulerParam.totalDuration` is in the unit of your `activationType`: slots (about 200 ms each) for `ActivationType.Slot`, seconds for `ActivationType.Timestamp`.
- See [buildCurve](#buildcurve) notes for details on migration fee option behavior and `marketCapFeeSchedulerParams` constraints.

---

## Pool Functions

### swap

Swaps between base and quote or quote and base on the Dynamic Bonding Curve.

**Function**

```typescript
swap(params: SwapParams): Promise<{ instructions: Instruction[] }>
```

**Parameters**

```typescript
interface SwapParams {
    owner: TransactionSigner // The person swapping the tokens
    amountIn: bigint // The amount of quote or base tokens to swap
    minimumAmountOut: bigint // The minimum amount of quote or base tokens to receive
    swapBaseForQuote: boolean // Whether to swap base for quote. true = swap base for quote, false = swap quote for base
    pool: Address // The pool address
    referralTokenAccount: Address | null // The referral token account (optional)
    payer?: TransactionSigner // The payer of the transaction (optional)
    receiver?: Address // The wallet that receives the output (optional, defaults to owner)
}
```

**Returns**

- `{ instructions }`. Signers: `owner`, and `payer` when it is given.

**Example**

```typescript
const amountIn = await prepareSwapAmountParam(1, NATIVE_MINT, rpc)

const virtualPoolState = await client.state.getPool(poolAddress)
if (!virtualPoolState) throw new Error('Pool not found')
const poolConfigState = await client.state.getPoolConfig(
    virtualPoolState.poolState.config
)
if (!poolConfigState) throw new Error('Config not found')
const currentPoint = await getCurrentPoint(rpc, poolConfigState.activationType)

const quote = client.pool.swapQuote({
    virtualPool: virtualPoolState,
    config: poolConfigState,
    swapBaseForQuote: false,
    amountIn,
    slippageBps: 50,
    currentPoint,
})

const { instructions } = await client.pool.swap({
    owner: wallet,
    amountIn,
    minimumAmountOut: quote.minimumAmountOut,
    swapBaseForQuote: false,
    pool: poolAddress,
    referralTokenAccount: null,
    payer,
})
```

**Notes**

- The owner must have sufficient balance for the swap.
- `minimumAmountOut` protects against slippage. Take it from [swapQuote](#swapquote), or use [swap2](#swap2) with [swapQuote2](#swapquote2).
- The `referralTokenAccount` parameter is an optional token account. If provided, the referral fee will be applied to the transaction.
- The pool address can be derived using `deriveDbcPoolAddress`.
- The `payer` parameter is optional. If not provided, the owner will be used as the payer to fund ATA creation.
- The `receiver` parameter is optional. If provided, the output goes to the receiver's associated token account, which the payer creates if it does not exist. The input still comes from the `owner`'s token account, and the receiver does not sign. If the output is SOL and the receiver is not the `owner`, the receiver gets it as SOL, through a temporary wrapped SOL account derived from the `owner`, and also gets that account's rent, which the payer funds.

---

### swapQuote

Gets the exact swap out quotation in between quote and base swaps (only ExactIn).

**Function**

```typescript
swapQuote(params: SwapQuoteParams): SwapQuoteResult
```

**Parameters**

```typescript
interface SwapQuoteParams {
    virtualPool: VirtualPool // The virtual pool account state, from client.state.getPool
    config: PoolConfig // The pool config account state, from client.state.getPoolConfig
    swapBaseForQuote: boolean // True for base->quote, false for quote->base
    amountIn: bigint // The amount of tokens to swap in
    slippageBps?: number // The slippage in bps, 0 to 10_000. Defaults to 0
    hasReferral?: boolean // Whether to include a referral fee. Defaults to false
    eligibleForFirstSwapWithMinFee?: boolean // True only for the pool's first swap bundled with initialize_pool. Defaults to false
    currentPoint: bigint // The current point
} & QuoteTransferFees

type QuoteTransferFees = {
    currentEpoch?: bigint
    baseMint?: Account<Mint> // The decoded base mint account
    quoteMint?: Account<Mint> // The decoded quote mint account
    baseTransferFeeBasisPoints?: number
}
```

**Returns**

```typescript
interface SwapQuoteResult {
    actualInputAmount: bigint // The input after the trading fee and any transfer fee
    outputAmount: bigint // The output before any transfer fee on the output mint
    nextSqrtPrice: bigint
    tradingFee: bigint
    protocolFee: bigint
    referralFee: bigint
    minimumAmountOut: bigint // excludedTransferFeeAmountOut reduced by slippageBps
    includedTransferFeeAmountIn: bigint // What the user pays, equal to amountIn
    excludedTransferFeeAmountOut: bigint // What the user receives
}
```

**Example**

```typescript
const amountIn = await prepareSwapAmountParam(1, NATIVE_MINT, rpc)

const virtualPoolState = await client.state.getPool(poolAddress)
if (!virtualPoolState) throw new Error('Pool not found')
const poolConfigState = await client.state.getPoolConfig(
    virtualPoolState.poolState.config
)
if (!poolConfigState) throw new Error('Config not found')
const currentPoint = await getCurrentPoint(rpc, poolConfigState.activationType)

const quote = client.pool.swapQuote({
    virtualPool: virtualPoolState,
    config: poolConfigState,
    swapBaseForQuote: false,
    amountIn,
    slippageBps: 50,
    currentPoint,
})
```

**Notes**

- `amountIn` is in the smallest unit of the input token (lamports for SOL) and includes any transfer fee on the input mint.
- A Token-2022 quote mint needs `quoteMint` and `currentEpoch`; `getSwapQuoteTransferFees` fetches them.
- `eligibleForFirstSwapWithMinFee` applies only when the config has `enableFirstSwapWithMinFee`, `hasReferral` is false and the pool has not swapped.

---

### swap2

Swaps between base and quote or quote and base on the Dynamic Bonding Curve with specific swap modes (ExactIn, ExactOut, PartialFill).

**Function**

```typescript
swap2(params: Swap2Params): Promise<{ instructions: Instruction[] }>
```

**Parameters**

```typescript
interface Swap2Params {
    owner: TransactionSigner // The wallet performing the swap
    pool: Address // The pool address to swap on
    swapBaseForQuote: boolean // True for base->quote, false for quote->base
    referralTokenAccount: Address | null // The referral token account (optional)
    payer?: TransactionSigner // The payer of the transaction (optional)
    receiver?: Address // The wallet that receives the output (optional, defaults to owner)
} & (
    | {
          swapMode: SwapMode.ExactIn // Swap exact input amount
          amountIn: bigint // The exact amount to swap in
          minimumAmountOut: bigint // Minimum amount expected out (slippage protection)
      }
    | {
          swapMode: SwapMode.PartialFill // Allow partial fills
          amountIn: bigint // The amount to swap in
          minimumAmountOut: bigint // Minimum amount expected out (slippage protection)
      }
    | {
          swapMode: SwapMode.ExactOut // Swap for exact output amount
          amountOut: bigint // The exact amount desired out
          maximumAmountIn: bigint // Maximum amount willing to pay in (slippage protection)
      }
)
```

**Returns**

- `{ instructions }`. Signers: `owner`, and `payer` when it is given.

**Example**

```typescript
const amountIn = await prepareSwapAmountParam(1, NATIVE_MINT, rpc)

const virtualPoolState = await client.state.getPool(poolAddress)
if (!virtualPoolState) throw new Error('Pool not found')
const poolConfigState = await client.state.getPoolConfig(
    virtualPoolState.poolState.config
)
if (!poolConfigState) throw new Error('Config not found')
const currentPoint = await getCurrentPoint(rpc, poolConfigState.activationType)

const quote = client.pool.swapQuote2({
    virtualPool: virtualPoolState,
    config: poolConfigState,
    swapBaseForQuote: false,
    amountIn,
    slippageBps: 50,
    currentPoint,
    swapMode: SwapMode.PartialFill,
})

const { instructions } = await client.pool.swap2({
    amountIn,
    minimumAmountOut: quote.minimumAmountOut,
    swapMode: SwapMode.PartialFill,
    swapBaseForQuote: false,
    owner: wallet,
    pool: poolAddress,
    referralTokenAccount: null,
    payer,
})
```

**Notes**

- The `swapMode` parameter determines the type of swap:
    - `SwapMode.ExactIn`: Swap exact input amount
    - `SwapMode.PartialFill`: Allow partial fills
    - `SwapMode.ExactOut`: Swap for exact output amount
- The `amountIn` is the amount of tokens you want to swap, denominated in the smallest unit and token decimals. (e.g., lamports for SOL).
- `minimumAmountOut` (`ExactIn`, `PartialFill`) and `maximumAmountIn` (`ExactOut`) protect against slippage. Take them from [swapQuote2](#swapquote2), which returns them with `slippageBps` applied.
- The `referralTokenAccount` parameter is an optional token account. If provided, the referral fee will be applied to the transaction.
- The `payer` parameter is optional. If not provided, the owner will be used as the payer to fund ATA creation.
- The `receiver` parameter is optional. If provided, the output goes to the receiver's associated token account, which the payer creates if it does not exist. The input still comes from the `owner`'s token account, and the receiver does not sign. If the output is SOL and the receiver is not the `owner`, the receiver gets it as SOL, through a temporary wrapped SOL account derived from the `owner`, and also gets that account's rent, which the payer funds.

---

### swap2WithTransferHook

Swaps on a transfer-hook pool using `SwapMode.ExactIn`, `SwapMode.ExactOut`, or `SwapMode.PartialFill`.

**Function**

```typescript
swap2WithTransferHook(params: Swap2Params): Promise<{ instructions: Instruction[] }>
```

**Parameters**

```typescript
interface Swap2Params {
    owner: TransactionSigner // The wallet performing the swap
    pool: Address // The pool address to swap on
    swapBaseForQuote: boolean // True for base->quote, false for quote->base
    referralTokenAccount: Address | null // The referral token account (optional)
    payer?: TransactionSigner // The payer of the transaction (optional)
    receiver?: Address // The wallet that receives the output (optional, defaults to owner)
} & (
    | {
          swapMode: SwapMode.ExactIn // Swap exact input amount
          amountIn: bigint // The exact amount to swap in
          minimumAmountOut: bigint // Minimum amount expected out (slippage protection)
      }
    | {
          swapMode: SwapMode.PartialFill // Allow partial fills
          amountIn: bigint // The amount to swap in
          minimumAmountOut: bigint // Minimum amount expected out (slippage protection)
      }
    | {
          swapMode: SwapMode.ExactOut // Swap for exact output amount
          amountOut: bigint // The exact amount desired out
          maximumAmountIn: bigint // Maximum amount willing to pay in (slippage protection)
      }
)
```

**Returns**

- `{ instructions }`. Signers: `owner`, and `payer` when it is given.

**Example**

```typescript
const amountIn = await prepareSwapAmountParam(1, NATIVE_MINT, rpc)

const virtualPoolState = await client.state.getPool(poolAddress)
if (!virtualPoolState) throw new Error('Pool not found')
const poolConfigState = await client.state.getPoolConfig(
    virtualPoolState.poolState.config
)
if (!poolConfigState) throw new Error('Config not found')
const currentPoint = await getCurrentPoint(rpc, poolConfigState.activationType)

const quote = client.pool.swapQuote2({
    virtualPool: virtualPoolState,
    config: poolConfigState,
    swapBaseForQuote: false,
    amountIn,
    slippageBps: 50,
    currentPoint,
    swapMode: SwapMode.ExactIn,
})

const { instructions } = await client.pool.swap2WithTransferHook({
    amountIn,
    minimumAmountOut: quote.minimumAmountOut,
    swapMode: SwapMode.ExactIn,
    swapBaseForQuote: false,
    owner: wallet,
    pool: poolAddress,
    referralTokenAccount: null,
    payer,
})
```

**Notes**

- Use this function for pools whose base mint has a Token-2022 transfer hook.
- The SDK derives and appends the transfer-hook remaining accounts for the base mint.
- If `referralTokenAccount` is provided and the referral fee is in the base token, the SDK also includes the transfer-hook accounts of the referral transfer.
- The `receiver` parameter is optional. If provided, the output goes to the receiver's associated token account, which the payer creates if it does not exist. The input still comes from the `owner`'s token account, and the receiver does not sign. If the output is SOL and the receiver is not the `owner`, the receiver gets it as SOL, through a temporary wrapped SOL account derived from the `owner`, and also gets that account's rent, which the payer funds.

---

### swapQuote2

Gets the exact swap out quotation in between quote and base swaps with specific swap modes (ExactIn, ExactOut, PartialFill). `currentPoint` is required. It is the chain's current point and is not taken from `activationPoint`.

**Function**

```typescript
swapQuote2(
    params: SwapQuote2Params & {
        swapMode: SwapMode.ExactIn | SwapMode.PartialFill
    }
): SwapQuote2Result & { minimumAmountOut: bigint }
swapQuote2(
    params: SwapQuote2Params & { swapMode: SwapMode.ExactOut }
): SwapQuote2Result & { maximumAmountIn: bigint }
swapQuote2(params: SwapQuote2Params): SwapQuote2Result
```

**Parameters**

```typescript
interface SwapQuote2Params {
    virtualPool: VirtualPool // The virtual pool account state, from client.state.getPool
    config: PoolConfig // The pool config account state, from client.state.getPoolConfig
    swapBaseForQuote: boolean // True for base->quote, false for quote->base
    hasReferral?: boolean // Whether to include a referral fee. Defaults to false
    eligibleForFirstSwapWithMinFee?: boolean // True only for the pool's first swap bundled with initialize_pool. Defaults to false
    currentPoint: bigint // The current point
    slippageBps?: number // The slippage in bps, 0 to 10_000. Defaults to 0
} & (
    | {
          swapMode: SwapMode.ExactIn // Swap exact input amount
          amountIn: bigint // The exact amount to swap in
      }
    | {
          swapMode: SwapMode.PartialFill // Allow partial fills
          amountIn: bigint // The amount to swap in
      }
    | {
          swapMode: SwapMode.ExactOut // Swap for exact output amount
          amountOut: bigint // The exact amount to swap out
      }
) &
    QuoteTransferFees // currentEpoch, baseMint, quoteMint, baseTransferFeeBasisPoints, see getSwapQuoteTransferFees
```

**Returns**

```typescript
interface SwapQuote2Result {
    includedFeeInputAmount: bigint // The input before the trading fee
    excludedFeeInputAmount: bigint // The input after the trading fee
    amountLeft: bigint // The input the curve could not take. Non-zero only for PartialFill
    outputAmount: bigint
    nextSqrtPrice: bigint
    tradingFee: bigint
    protocolFee: bigint
    referralFee: bigint
    minimumAmountOut?: bigint // ExactIn and PartialFill
    maximumAmountIn?: bigint // ExactOut
    includedTransferFeeAmountIn: bigint // What the user pays
    excludedTransferFeeAmountOut: bigint // What the user receives
}
```

`minimumAmountOut` is always set for `ExactIn` and `PartialFill`, and `maximumAmountIn` for `ExactOut`, so `quote.minimumAmountOut` can be passed straight to `swap2`.

**Example**

```typescript
const amountIn = await prepareSwapAmountParam(1, NATIVE_MINT, rpc)

const virtualPoolState = await client.state.getPool(poolAddress)
if (!virtualPoolState) throw new Error('Pool not found')
const poolConfigState = await client.state.getPoolConfig(
    virtualPoolState.poolState.config
)
if (!poolConfigState) throw new Error('Config not found')
const currentPoint = await getCurrentPoint(rpc, poolConfigState.activationType)

const quote = client.pool.swapQuote2({
    virtualPool: virtualPoolState,
    config: poolConfigState,
    swapBaseForQuote: false,
    amountIn,
    slippageBps: 50,
    currentPoint,
    swapMode: SwapMode.PartialFill,
})
```

**Notes**

- The `swapMode` parameter determines the type of swap:
    - `SwapMode.ExactIn`: Swap exact input amount
    - `SwapMode.PartialFill`: Allow partial fills. The quote throws when rounding reconstructs an input larger than `amountIn`
    - `SwapMode.ExactOut`: Swap for exact output amount
- The `amountIn` is the amount of tokens you want to swap, denominated in the smallest unit and token decimals. (e.g., lamports for SOL).
- `slippageBps` is in basis points, from 0 to 10_000, and defaults to 0. It lowers `minimumAmountOut` (`ExactIn`, `PartialFill`) or raises `maximumAmountIn` (`ExactOut`) by that share.
- `hasReferral` makes the quote include the referral fee. Pass a `referralTokenAccount` to `swap2` to match it.
- `eligibleForFirstSwapWithMinFee` quotes the minimum base fee, and applies only when the config has `enableFirstSwapWithMinFee`, `hasReferral` is false and the pool has not swapped.
- Transfer fees are applied before the curve on the input mint and after the curve on the output mint. `amountIn` and `amountOut` are the amounts the user pays and receives. `includedTransferFeeAmountIn` is what the user pays. `excludedTransferFeeAmountOut` is what the user receives. `minimumAmountOut` and `maximumAmountIn` use those amounts.
- A base transfer fee is read from `config.transferFeeFlag` when `baseMint` is omitted. Flag 1 uses `config.transferFeeBasisPoints` and a maximum fee of `u64::MAX`. Pass `baseMint` to use the mint's epoch fee, or `baseTransferFeeBasisPoints` before the mint exists. `currentEpoch` is required when either mint is set. A fee with basis points of 0 or a maximum fee of 0 charges nothing.
- When `config.quoteTokenFlag` is Token-2022, the decoded `quoteMint` account and `currentEpoch` are required, because the program applies the quote mint's fee for the current epoch. `getSwapQuoteTransferFees` fetches that mint. Pass the pool's base mint to fetch its epoch fee too. With neither a Token-2022 quote mint nor a base mint, it returns an empty object:

```typescript
const quote = client.pool.swapQuote2({
    virtualPool: virtualPoolState,
    config: poolConfigState,
    swapBaseForQuote: false,
    amountIn,
    slippageBps: 50,
    currentPoint,
    swapMode: SwapMode.ExactIn,
    ...(await getSwapQuoteTransferFees(rpc, poolConfigState, {
        baseMint: virtualPoolState.poolState.baseMint,
    })),
})
```

---

### getQuoteFromInputAmount

Quotes a swap from an input amount before a pool exists. `config` is a `ConfigParameters` value, which is what `buildCurve` returns and what `createConfig` takes, or a decoded `PoolConfig`, for example to quote a creator's first buy on an existing config. The quote is the pool `initialize_pool` would write at `currentPoint`: sqrt price is `sqrtStartPrice`, volatility is zero, and `hasSwap` is 0. Elapsed time is 0, so a fee scheduler is at the cliff fee.

**Function**

```typescript
getQuoteFromInputAmount(
        params: SimulatedQuoteFromInputAmountParams
    ): SwapQuote2Result
```

**Parameters**

```typescript
type SimulatedQuoteFromInputAmountParams = {
    config: ConfigParameters | PoolConfig
    swapBaseForQuote: boolean // True for base->quote, false for quote->base
    amountIn: bigint
    swapMode?: SwapMode.ExactIn | SwapMode.PartialFill
    slippageBps?: number
    hasReferral?: boolean
    currentPoint?: bigint // Initialization point. Omit to use 0
    eligibleForFirstSwapWithMinFee?: boolean
    quoteTokenFlag?: number // TokenType.Token2022 when the quote mint is Token-2022. Must match the stored flag when config is a PoolConfig
} & QuoteTransferFees
```

**Returns**

`SwapQuote2Result`, including `includedFeeInputAmount`, `excludedFeeInputAmount`, `outputAmount`, `amountLeft`, `minimumAmountOut`, fees, and `nextSqrtPrice`.

**Example**

```typescript
// curveParams: the BuildCurveParams from the buildCurve example
const curveConfig = buildCurve(curveParams)

const quote = client.pool.getQuoteFromInputAmount({
    config: curveConfig,
    swapBaseForQuote: false, // quote -> base
    amountIn: 100_000_000n,
    swapMode: SwapMode.ExactIn,
    slippageBps: 100,
})
```

**Notes**

- `migrationSqrtPrice` is computed the way `process_create_config` computes it, from `migrationQuoteThreshold`, `sqrtStartPrice`, and `curve`.
- `SwapMode.ExactIn` throws if the full input cannot be absorbed by the curve. Use `SwapMode.PartialFill` to fill up to the available curve liquidity and inspect `amountLeft`.
- Omit `currentPoint` to use 0 for both the activation point and the current point. A caller-supplied `currentPoint` is used for both, so elapsed time stays 0.
- Pass `baseTransferFeeBasisPoints` when `createConfig2` sets a base transfer fee. Pass `quoteTokenFlag: TokenType.Token2022` for a Token-2022 quote mint; `quoteMint` and `currentEpoch` are then required. `quoteMint` here is the decoded `Mint` account, not its address. `getSwapQuoteTransferFees` fetches both before the config exists:

```typescript
const quote = client.pool.getQuoteFromInputAmount({
    config: curveConfig,
    swapBaseForQuote: false,
    amountIn: 10_000_000n,
    quoteTokenFlag: TokenType.Token2022,
    ...(await getSwapQuoteTransferFees(rpc, {
        quoteMint, // Address of the Token-2022 quote mint
        quoteTokenFlag: TokenType.Token2022,
    })),
})
```

- A decoded `PoolConfig` uses its stored `quoteTokenFlag`, `transferFeeFlag` and `transferFeeBasisPoints`; a `quoteTokenFlag` that differs from the stored one throws. A Token-2022 quote mint still needs `quoteMint` and `currentEpoch`:

```typescript
const poolConfig = await client.state.getPoolConfig(configAddress)
if (!poolConfig) throw new Error('Config not found')

const quote = client.pool.getQuoteFromInputAmount({
    config: poolConfig,
    swapBaseForQuote: false,
    amountIn: 10_000_000n,
    ...(await getSwapQuoteTransferFees(rpc, poolConfig)),
})
```

- A pool that already exists is quoted with `swapQuote2`.

---

### getQuoteFromOutputAmount

Quotes an exact-out swap before a pool exists, using the same initial pool as `getQuoteFromInputAmount`. `config` can also be a decoded `PoolConfig`, which uses its stored quote token flag and transfer fee.

**Function**

```typescript
getQuoteFromOutputAmount(
        params: SimulatedQuoteFromOutputAmountParams
    ): SwapQuote2Result
```

**Parameters**

```typescript
type SimulatedQuoteFromOutputAmountParams = {
    config: ConfigParameters | PoolConfig
    swapBaseForQuote: boolean // True for base->quote, false for quote->base
    amountOut: bigint
    slippageBps?: number
    hasReferral?: boolean
    currentPoint?: bigint // Initialization point. Omit to use 0
    eligibleForFirstSwapWithMinFee?: boolean
    quoteTokenFlag?: number // TokenType.Token2022 when the quote mint is Token-2022. Must match the stored flag when config is a PoolConfig
} & QuoteTransferFees
```

**Returns**

`SwapQuote2Result`, including `includedFeeInputAmount`, `excludedFeeInputAmount`, `outputAmount`, `maximumAmountIn`, fees, and `nextSqrtPrice`.

**Example**

```typescript
// curveParams: the BuildCurveParams from the buildCurve example
const curveConfig = buildCurve(curveParams)

const quote = client.pool.getQuoteFromOutputAmount({
    config: curveConfig,
    swapBaseForQuote: false, // quote -> base
    amountOut: 1_000_000_000_000n,
    slippageBps: 100,
})

console.log('required input:', quote.includedFeeInputAmount.toString())
console.log('maximum input with slippage:', quote.maximumAmountIn?.toString())
```

**Notes**

- It throws if the requested output is not fillable by the curve.
- Amounts are returned in token base units. Use token decimals when displaying human-readable values.

---

## Migration Functions

### createLocker

Creates a new locker account when migrating from Dynamic Bonding Curve to DAMM V1 or DAMM V2. This function is called when `lockedVesting` is enabled in the config key.

**Function**

```typescript
createLocker(params: CreateLockerParams): Promise<{ instructions: Instruction[] }>
```

**Parameters**

```typescript
interface CreateLockerParams {
    payer: TransactionSigner // The payer of the transaction
    pool: Address // The pool address
}
```

**Returns**

- `{ instructions }`. Signer: `payer`.

**Example**

```typescript
const { instructions } = await client.migration.createLocker({
    payer,
    pool: poolAddress,
})
```

**Notes**

- This function is called when `lockedVesting` is enabled in the config key.

---

### withdrawLeftover

Withdraws leftover tokens from the Dynamic Bonding Curve pool.

**Function**

```typescript
withdrawLeftover(
        params: WithdrawLeftoverParams
    ): Promise<{ instructions: Instruction[] }>
```

**Parameters**

```typescript
interface WithdrawLeftoverParams {
    payer: TransactionSigner // The payer of the transaction
    pool: Address // The pool address
    leftoverReceiver?: TransactionSigner // The leftover receiver, when the base mint charges a transfer fee
}
```

**Returns**

- `{ instructions }`. Signers: `payer`, and `leftoverReceiver` when the base mint charges a transfer fee on the leftover.

**Example**

```typescript
const { instructions } = await client.migration.withdrawLeftover({
    payer,
    pool: poolAddress,
})
```

**Notes**

- This function is called when there are leftover tokens in the Dynamic Bonding Curve pool after migration.
- The leftover tokens will be sent to the `leftoverReceiver` that was specified in the config key.
- When the base mint charges a transfer fee on the leftover, the leftover receiver must sign. Pass its signer as `leftoverReceiver`. Without it the account is still marked as a signer, for a signature added later.

---

### createDammV1MigrationMetadata

Deprecated: DAMM V1 no longer accepts new pools, so a pool can only migrate to DAMM V2. Creates a DAMM V1 migration metadata account.

**Function**

```typescript
createDammV1MigrationMetadata(
        params: CreateDammV1MigrationMetadataParams
    ): Promise<{ instructions: Instruction[] }>
```

**Parameters**

```typescript
interface CreateDammV1MigrationMetadataParams {
    payer: TransactionSigner // The payer of the transaction
    virtualPool: Address // The virtual pool address
    config: Address // The config address
}
```

**Returns**

- `{ instructions }`. Signer: `payer`.

**Example**

```typescript
const { instructions } = await client.migration.createDammV1MigrationMetadata({
    payer,
    virtualPool: poolAddress,
    config: configAddress,
})
```

**Notes**

- This function must be called before `migrateToDammV1`.

---

### migrateToDammV1

Deprecated: use [migrateToDammV2](#migratetodammv2). DAMM V1 no longer accepts new pools, so this transaction fails.

**Function**

```typescript
migrateToDammV1(params: MigrateToDammV1Params): Promise<{ instructions: Instruction[] }>
```

**Parameters**

```typescript
interface MigrateToDammV1Params {
    payer: TransactionSigner // The payer of the transaction
    pool: Address // The pool address
    dammConfig?: Address // The DAMM v1 config. Defaults to DAMM_V1_MIGRATION_FEE_ADDRESS[migrationFeeOption] of the pool's config
}
```

**Returns**

- `{ instructions }`. Signer: `payer`.

**Example**

```typescript
const { instructions } = await client.migration.migrateToDammV1({
    payer,
    pool: poolAddress,
    dammConfig: address('8f848CEy8eY6PhJ3VcemtBDzPPSD4Vq7aJczLZ3o8MmX'),
})
```

**Notes**

- `dammConfig` defaults to `DAMM_V1_MIGRATION_FEE_ADDRESS[migrationFeeOption]` for the pool's config. DAMM v1 has no config for `MigrationFeeOption.Customizable`, so the call throws unless you pass `dammConfig`. The addresses are in the [README.md](https://github.com/MeteoraAg/dynamic-bonding-curve-sdk/blob/main/packages/dynamic-bonding-curve/README.md).
- The migration uses more compute units than the default limit allows, and the builder does not set one. Set a limit of 500,000 on the transaction message with `setTransactionMessageComputeUnitLimit`, or send with the version 1 helper of [Sending a Transaction](#sending-a-transaction), which takes the limit from a simulation.

---

### lockDammV1LpToken

Deprecated: DAMM V1 no longer locks LP tokens, so this transaction fails.

**Function**

```typescript
lockDammV1LpToken(params: DammLpTokenParams): Promise<{ instructions: Instruction[] }>
```

**Parameters**

```typescript
interface DammLpTokenParams {
    payer: TransactionSigner // The payer of the transaction
    pool: Address // The pool address
    dammConfig?: Address // The DAMM v1 config. Defaults to DAMM_V1_MIGRATION_FEE_ADDRESS[migrationFeeOption] of the pool's config
    isPartner: boolean // Whether the LP token is a partner
}
```

**Returns**

- `{ instructions }`. Signer: `payer`.

**Example**

```typescript
const { instructions } = await client.migration.lockDammV1LpToken({
    payer,
    pool: poolAddress,
    dammConfig,
    isPartner: true,
})
```

**Notes**

- This function is called when the `creatorPermanentLockedLiquidityPercentage` or `partnerPermanentLockedLiquidityPercentage` is > 0.
- `dammConfig` defaults to `DAMM_V1_MIGRATION_FEE_ADDRESS[migrationFeeOption]` for the pool's config. DAMM v1 has no config for `MigrationFeeOption.Customizable`, so the call throws unless you pass `dammConfig`. The addresses are in the [README.md](https://github.com/MeteoraAg/dynamic-bonding-curve-sdk/blob/main/packages/dynamic-bonding-curve/README.md).

---

### claimDammV1LpToken

Claims a DAMM V1 LP token for a partner or creator.

**Function**

```typescript
claimDammV1LpToken(params: DammLpTokenParams): Promise<{ instructions: Instruction[] }>
```

**Parameters**

```typescript
interface DammLpTokenParams {
    payer: TransactionSigner // The payer of the transaction
    pool: Address // The pool address
    dammConfig?: Address // The DAMM v1 config. Defaults to DAMM_V1_MIGRATION_FEE_ADDRESS[migrationFeeOption] of the pool's config
    isPartner: boolean // Whether the LP token is a partner
}
```

**Returns**

- `{ instructions }`. Signer: `payer`.

**Example**

```typescript
const { instructions } = await client.migration.claimDammV1LpToken({
    payer,
    pool: poolAddress,
    dammConfig,
    isPartner: true,
})
```

**Notes**

- This function is called when the `creatorLiquidityPercentage` or `partnerLiquidityPercentage` is > 0.
- `dammConfig` defaults to `DAMM_V1_MIGRATION_FEE_ADDRESS[migrationFeeOption]` for the pool's config. DAMM v1 has no config for `MigrationFeeOption.Customizable`, so the call throws unless you pass `dammConfig`. The addresses are in the [README.md](https://github.com/MeteoraAg/dynamic-bonding-curve-sdk/blob/main/packages/dynamic-bonding-curve/README.md).

---

### migrateToDammV2

Migrates the Dynamic Bonding Curve pool to DAMM V2.

**Function**

```typescript
migrateToDammV2(
        params: MigrateToDammV2Params
    ): Promise<MigrateToDammV2Response>
```

**Parameters**

```typescript
interface MigrateToDammV2Params {
    payer: TransactionSigner // The payer of the transaction
    pool: Address // The pool address
    dammConfig?: Address // The DAMM v2 config. Defaults to DAMM_V2_MIGRATION_FEE_ADDRESS[migrationFeeOption] of the pool's config
}
```

**Returns**

```typescript
interface MigrateToDammV2Response {
    instructions: Instruction[]
    firstPositionNftKeypair: KeyPairSigner // Signs the transaction
    secondPositionNftKeypair: KeyPairSigner // Signs the transaction
}
```

The transaction creates two DAMM v2 position NFT mints, so both keypairs must sign along with the payer.

**Example**

```typescript
const { instructions } = await client.migration.migrateToDammV2({
    payer,
    pool: poolAddress,
})

await send(instructions, payer)
```

**Notes**

- The SDK does not check the quote mint's transfer fee; the program does. It rejects a version 0 config when the quote mint's current transfer fee is non-zero. Any other version with `transferFeeFlag` 1, or a quote mint that has a transfer fee or a live transfer fee config authority, must use a constant token supply, no locked vesting, `MigrationFeeOption.Customizable`, and `MigratedCollectFeeMode.Compounding`.
- On that path, `getTransferFeeMigrationPositionSplit` returns the second position's numerator and liquidity.
- `dammConfig` defaults to `DAMM_V2_MIGRATION_FEE_ADDRESS[migrationFeeOption]` for the pool's config. The addresses are in the [README.md](https://github.com/MeteoraAg/dynamic-bonding-curve-sdk/blob/main/packages/dynamic-bonding-curve/README.md).
- The migration uses more compute units than the default limit allows, and the builder does not set one. Set a limit of 600,000 on the transaction message with `setTransactionMessageComputeUnitLimit`, or send with the version 1 helper of [Sending a Transaction](#sending-a-transaction), which takes the limit from a simulation.

---

## Creator Functions

### createPool

Creates a new pool with the config key.

**Function**

```typescript
createPool(params: CreatePoolParams): Promise<{ instructions: Instruction[] }>
```

**Parameters**

```typescript
interface CreatePoolParams {
    baseMint: TransactionSigner // The base mint address (generated by you)
    config: Address // The config account address
    name: string // The name of the pool
    symbol: string // The symbol of the pool
    uri: string // The uri of the pool
    payer: TransactionSigner // The payer of the transaction
    poolCreator: TransactionSigner // The pool creator of the transaction
    tokenBadge?: Address // Deprecated. The SDK derives the quote mint's token badge when the mint needs one
}
```

**Returns**

- `{ instructions }`. Signers: `payer`, `baseMint`, `poolCreator`.

**Example**

```typescript
const { instructions } = await client.creator.createPool({
    baseMint,
    config: configAddress,
    name: 'Meteora',
    symbol: 'MET',
    uri: 'https://launch.meteora.ag',
    payer,
    poolCreator,
})
```

**Notes**

- The poolCreator is required to sign when creating the pool.
- It throws for a transfer-hook config. Use [createPoolWithTransferHook](#createpoolwithtransferhook).
- Existing configs with `BaseFeeMode.RateLimiter` or `MigrationOption.MET_DAMM` cannot create new pools.

---

### createPoolWithTransferHook

Creates a Token-2022 transfer-hook pool from an existing transfer-hook config.

**Function**

```typescript
createPoolWithTransferHook(
        params: CreatePoolWithTransferHookParams
    ): Promise<{ instructions: Instruction[] }>
```

**Parameters**

```typescript
interface CreatePoolWithTransferHookParams {
    baseMint: TransactionSigner // The base mint address (generated by you)
    config: Address // The transfer-hook config account address
    name: string // The name of the pool
    symbol: string // The symbol of the pool
    uri: string // The URI of the pool
    payer: TransactionSigner // The payer of the transaction
    poolCreator: TransactionSigner // The pool creator of the transaction
    transferHookProgram?: Address // The Token-2022 transfer-hook program. Defaults to the config's; a different program throws
    tokenBadge?: Address // Deprecated. The SDK derives the quote mint's token badge when the mint needs one
}
```

**Returns**

- `{ instructions }`. Signers: `payer`, `baseMint`, `poolCreator`.

**Example**

```typescript
const { instructions } = await client.creator.createPoolWithTransferHook({
    baseMint: baseMintKeypair,
    config: configAddress,
    name: 'Meteora',
    symbol: 'MET',
    uri: 'https://launch.meteora.ag/icons/logo.svg',
    payer,
    poolCreator,
})
```

**Notes**

- Use this function with configs created by `createConfigWithTransferHook`.
- The transfer-hook program is initialized on the pool's base mint.
- The config's `tokenType` must be `TokenType.Token2022`.

---

### createPoolWithFirstBuy

Creates a new pool with the config key and buys the token immediately.

**Function**

```typescript
createPoolWithFirstBuy(
        params: CreatePoolWithFirstBuyParams
    ): Promise<{ instructions: Instruction[] }>
```

**Parameters**

```typescript
interface CreatePoolWithFirstBuyParams {
    createPoolParam: {
        baseMint: TransactionSigner // The base mint address (generated by you)
        config: Address // The config account address
        name: string // The name of the pool
        symbol: string // The symbol of the pool
        uri: string // The uri of the pool
        payer: TransactionSigner // The payer of the transaction
        poolCreator: TransactionSigner // The pool creator of the transaction
        tokenBadge?: Address // Deprecated. The SDK derives the quote mint's token badge when the mint needs one
    }
    firstBuyParam?: {
        // Optional first buy param
        buyer: TransactionSigner // The buyer of the transaction
        receiver?: Address // Optional: The receiver of the transaction
        buyAmount: bigint // The quote token amount to spend
        minimumAmountOut: bigint // The minimum amount of tokens to receive
        referralTokenAccount: Address | null // The referral token account (optional)
    }
}
```

**Returns**

`{ instructions }`, the pool creation instructions, with first-buy instructions included when `firstBuyParam` is provided and `buyAmount > 0`. Signers: `payer`, `baseMint`, `poolCreator`, and `buyer` when the first buy is included.

**Example**

```typescript
const amountIn = await prepareSwapAmountParam(1, NATIVE_MINT, rpc)

const { instructions } = await client.creator.createPoolWithFirstBuy({
    createPoolParam: {
        baseMint,
        config: configAddress,
        name: 'Meteora',
        symbol: 'MET',
        uri: 'https://launch.meteora.ag/icons/logo.svg',
        payer,
        poolCreator,
    },
    firstBuyParam: {
        buyer,
        buyAmount: amountIn,
        minimumAmountOut: 1n,
        referralTokenAccount: null,
    },
})
```

**Notes**

- The `poolCreator` is required to sign when creating the pool.
- The `buyer` is required to sign when `firstBuyParam` is provided with `buyAmount > 0`.
- The `minimumAmountOut` parameter protects against slippage. Set it to a value slightly lower than the expected output.
- The `referralTokenAccount` parameter is an optional token account. If provided, the referral fee will be applied to the transaction.
- The `receiver` parameter is an optional account. If provided, the token will be sent to the receiver address.

---

### createPoolWithFirstBuyWithTransferHook

Creates a transfer-hook pool from an existing config and optionally appends a first buy that supports transfer-hook remaining accounts.

**Function**

```typescript
createPoolWithFirstBuyWithTransferHook(
        params: CreatePoolWithFirstBuyWithTransferHookParams
    ): Promise<{ instructions: Instruction[] }>
```

**Parameters**

```typescript
interface CreatePoolWithFirstBuyWithTransferHookParams {
    createPoolParam: CreatePoolWithTransferHookParams
    firstBuyParam?: {
        buyer: TransactionSigner // The buyer of the transaction
        receiver?: Address // Optional receiver of the bought tokens
        buyAmount: bigint // The quote token amount to spend
        minimumAmountOut: bigint // The minimum base token amount to receive
        referralTokenAccount: Address | null // The referral token account (optional)
        transferHookAccountsInfo: TransferHookAccountsInfo // The slice info for transferHookAccounts
        transferHookAccounts: AccountMeta[] // The transfer-hook remaining accounts for the base mint
    }
}
```

**Returns**

`{ instructions }`, the transfer-hook pool creation instructions, with first-buy instructions included when `firstBuyParam` is provided and `buyAmount > 0`. Signers: `payer`, `baseMint`, `poolCreator`, and `buyer` when the first buy is included.

**Example**

```typescript
const amountIn = await prepareSwapAmountParam(1, NATIVE_MINT, rpc)

const { instructions } =
    await client.creator.createPoolWithFirstBuyWithTransferHook({
        createPoolParam: {
            baseMint: baseMintKeypair,
            config: configAddress,
            name: 'Meteora',
            symbol: 'MET',
            uri: 'https://launch.meteora.ag/icons/logo.svg',
            payer: poolCreator,
            poolCreator,
        },
        firstBuyParam: {
            buyer: poolCreator,
            buyAmount: amountIn,
            minimumAmountOut: 0n,
            referralTokenAccount: null,
            // the hook's accounts for baseMint, as AccountMeta[]
            transferHookAccounts,
            transferHookAccountsInfo: {
                slices: [
                    {
                        accountsType: AccountsType.TransferHookBase,
                        length: transferHookAccounts.length,
                    },
                ],
            },
        },
    })
```

**Notes**

- `transferHookAccountsInfo` and `transferHookAccounts` are required. The base mint does not exist yet, so neither the SDK nor `addExtraAccountMetasForExecute` can read the hook's accounts from chain, and an empty list throws. Derive them yourself: the extra account meta list PDA of the hook program for `baseMint`, the accounts that list will hold, and the hook program, with one `AccountsType.TransferHookBase` slice per buy giving their count.
- The hook's extra account meta list for `baseMint` cannot exist before the pool creates the mint either. Insert its initialize instruction right after the pool initialization instruction, before the first buy.
- `createPoolParam.transferHookProgram` is optional and defaults to the config's transfer hook program.
- The `buyer` is required to sign when `firstBuyParam` is provided with `buyAmount > 0`.

---

### createPoolWithPartnerAndCreatorFirstBuy

Creates a new pool with the config key and buys the token immediately with partner and creator.

**Function**

```typescript
createPoolWithPartnerAndCreatorFirstBuy(
        params: CreatePoolWithPartnerAndCreatorFirstBuyParams
    ): Promise<{ instructions: Instruction[] }>
```

**Parameters**

```typescript
interface CreatePoolWithPartnerAndCreatorFirstBuyParams {
    createPoolParam: {
        baseMint: TransactionSigner // The base mint address (generated by you)
        config: Address // The config account address
        name: string // The name of the pool
        symbol: string // The symbol of the pool
        uri: string // The uri of the pool
        payer: TransactionSigner // The payer of the transaction
        poolCreator: TransactionSigner // The pool creator of the transaction
    }
    partnerFirstBuyParam?: {
        // Optional partner first buy param
        partner: TransactionSigner // The launchpad partner
        receiver: Address // The receiver of the transaction
        buyAmount: bigint // The quote token amount to spend
        minimumAmountOut: bigint // The minimum amount of tokens to receive
        referralTokenAccount: Address | null // The referral token account (optional)
    }
    creatorFirstBuyParam?: {
        // Optional creator first buy param
        creator: TransactionSigner // The pool creator
        receiver: Address // The receiver of the transaction
        buyAmount: bigint // The quote token amount to spend
        minimumAmountOut: bigint // The minimum amount of tokens to receive
        referralTokenAccount: Address | null // The referral token account (optional)
    }
}
```

**Returns**

`{ instructions }` of a single transaction containing pool creation and optional partner/creator first buy instructions. Partner and creator swap instructions are appended when their corresponding params are provided with `buyAmount > 0`. Signers: `payer`, `baseMint`, `poolCreator`, and `partner` and `creator` when their swap instructions are included.

**Example**

```typescript
const creatorAmountIn = await prepareSwapAmountParam(0.5, NATIVE_MINT, rpc)
const partnerAmountIn = await prepareSwapAmountParam(0.1, NATIVE_MINT, rpc)

const { instructions } =
    await client.creator.createPoolWithPartnerAndCreatorFirstBuy({
        createPoolParam: {
            baseMint,
            config: configAddress,
            name: 'Meteora',
            symbol: 'MET',
            uri: 'https://launch.meteora.ag/icons/logo.svg',
            payer,
            poolCreator,
        },
        partnerFirstBuyParam: {
            partner,
            receiver: partner.address,
            buyAmount: partnerAmountIn,
            minimumAmountOut: 1n,
            referralTokenAccount: null,
        },
        creatorFirstBuyParam: {
            creator,
            receiver: creator.address,
            buyAmount: creatorAmountIn,
            minimumAmountOut: 1n,
            referralTokenAccount: null,
        },
    })
```

**Notes**

- The `poolCreator` is required to sign when creating the pool.
- The `partner` is required to sign when `partnerFirstBuyParam` is provided with `buyAmount > 0`.
- The `creator` is required to sign when `creatorFirstBuyParam` is provided with `buyAmount > 0`.
- The `minimumAmountOut` parameter protects against slippage. Set it to a value slightly lower than the expected output.
- The `referralTokenAccount` parameter is an optional token account. If provided, the referral fee will be applied to the transaction.

---

### createPoolWithPartnerAndCreatorFirstBuyWithTransferHook

Creates a transfer-hook pool from an existing config and optionally appends partner and creator first buys that support transfer-hook remaining accounts.

**Function**

```typescript
createPoolWithPartnerAndCreatorFirstBuyWithTransferHook(
        params: CreatePoolWithPartnerAndCreatorFirstBuyWithTransferHookParams
    ): Promise<{ instructions: Instruction[] }>
```

**Parameters**

```typescript
interface CreatePoolWithPartnerAndCreatorFirstBuyWithTransferHookParams {
    createPoolParam: CreatePoolWithTransferHookParams
    partnerFirstBuyParam?: {
        partner: TransactionSigner // The launchpad partner
        receiver: Address // The receiver of the transaction
        buyAmount: bigint // The quote token amount to spend
        minimumAmountOut: bigint // The minimum base token amount to receive
        referralTokenAccount: Address | null // The referral token account (optional)
        transferHookAccountsInfo: TransferHookAccountsInfo // The slice info for transferHookAccounts
        transferHookAccounts: AccountMeta[] // The transfer-hook remaining accounts for the base mint
    }
    creatorFirstBuyParam?: {
        creator: TransactionSigner // The pool creator
        receiver: Address // The receiver of the transaction
        buyAmount: bigint // The quote token amount to spend
        minimumAmountOut: bigint // The minimum base token amount to receive
        referralTokenAccount: Address | null // The referral token account (optional)
        transferHookAccountsInfo: TransferHookAccountsInfo // The slice info for transferHookAccounts
        transferHookAccounts: AccountMeta[] // The transfer-hook remaining accounts for the base mint
    }
}
```

**Returns**

`{ instructions }` of a single transaction containing transfer-hook pool creation and optional partner/creator first buy instructions. Partner and creator swap instructions are appended when their corresponding params are provided with `buyAmount > 0`. Signers: `payer`, `baseMint`, `poolCreator`, and `partner` and `creator` when their swap instructions are included.

**Example**

```typescript
const creatorAmountIn = await prepareSwapAmountParam(0.5, NATIVE_MINT, rpc)
const partnerAmountIn = await prepareSwapAmountParam(0.1, NATIVE_MINT, rpc)

const { instructions } =
    await client.creator.createPoolWithPartnerAndCreatorFirstBuyWithTransferHook(
        {
            createPoolParam: {
                baseMint: baseMintKeypair,
                config: configAddress,
                name: 'Meteora',
                symbol: 'MET',
                uri: 'https://launch.meteora.ag/icons/logo.svg',
                payer: poolCreator,
                poolCreator,
            },
            partnerFirstBuyParam: {
                partner,
                receiver: partner.address,
                buyAmount: partnerAmountIn,
                minimumAmountOut: 1n,
                referralTokenAccount: null,
                // the hook's accounts for baseMint, as AccountMeta[]
                transferHookAccounts,
                transferHookAccountsInfo: {
                    slices: [
                        {
                            accountsType: AccountsType.TransferHookBase,
                            length: transferHookAccounts.length,
                        },
                    ],
                },
            },
            creatorFirstBuyParam: {
                creator: poolCreator,
                receiver: poolCreator.address,
                buyAmount: creatorAmountIn,
                minimumAmountOut: 1n,
                referralTokenAccount: null,
                // the hook's accounts for baseMint, as AccountMeta[]
                transferHookAccounts,
                transferHookAccountsInfo: {
                    slices: [
                        {
                            accountsType: AccountsType.TransferHookBase,
                            length: transferHookAccounts.length,
                        },
                    ],
                },
            },
        }
    )
```

**Notes**

- The `partner` is required to sign when `partnerFirstBuyParam` is provided with `buyAmount > 0`.
- The `creator` is required to sign when `creatorFirstBuyParam` is provided with `buyAmount > 0`.
- `transferHookAccountsInfo` and `transferHookAccounts` are required on each first buy. The base mint does not exist yet, so neither the SDK nor `addExtraAccountMetasForExecute` can read the hook's accounts from chain, and an empty list throws. Derive them yourself: the extra account meta list PDA of the hook program for `baseMint`, the accounts that list will hold, and the hook program, with one `AccountsType.TransferHookBase` slice per buy giving their count.
- The hook's extra account meta list for `baseMint` cannot exist before the pool creates the mint either. Insert its initialize instruction right after the pool initialization instruction, before the first buys.
- `createPoolParam.transferHookProgram` is optional and defaults to the config's transfer hook program.

---

### createPoolMetadata

Creates a new pool metadata account.

**Function**

```typescript
createPoolMetadata(
        params: CreateVirtualPoolMetadataParams
    ): Promise<{ instructions: Instruction[] }>
```

**Parameters**

```typescript
interface CreateVirtualPoolMetadataParams {
    virtualPool: Address // The virtual pool address
    name: string // The name of the pool
    website: string // The website of the pool
    logo: string // The logo of the pool
    creator: TransactionSigner // The creator of the pool
    payer: TransactionSigner // The payer of the transaction
}
```

**Returns**

- `{ instructions }`. Signers: `creator`, `payer`.

**Example**

```typescript
const { instructions } = await client.creator.createPoolMetadata({
    virtualPool: poolAddress,
    creator,
    name: 'Meteora',
    website: 'https://launch.meteora.ag',
    logo: 'https://launch.meteora.ag/icons/logo.svg',
    payer,
})
```

---

### claimCreatorTradingFee

Claims a creator trading fee. If your pool's config key has `creatorTradingFeePercentage` > 0, you can use this function to claim the trading fee for the pool creator.

**Function**

```typescript
claimCreatorTradingFee(
        params: ClaimCreatorTradingFeeParams
    ): Promise<{ instructions: Instruction[] }>
```

**Parameters**

```typescript
interface ClaimCreatorTradingFeeParams {
    creator: TransactionSigner // The creator of the pool
    payer: TransactionSigner // The payer of the transaction
    pool: Address // The pool address
    maxBaseAmount: bigint // The maximum amount of base tokens to claim
    maxQuoteAmount: bigint // The maximum amount of quote tokens to claim
    receiver?: Address // The wallet that will receive the tokens. Defaults to creator
}
```

**Returns**

- `{ instructions }`. Signers: `creator`, `payer`.

**Example**

```typescript
const { instructions } = await client.creator.claimCreatorTradingFee({
    creator,
    payer,
    pool: poolAddress,
    maxBaseAmount: 1000000000n,
    maxQuoteAmount: 1000000000n,
    receiver: receiver.address,
})
```

**Notes**

- `creator` signs and must be the pool's creator.
- You can indicate maxBaseAmount or maxQuoteAmount to be 0 to not claim Base or Quote tokens respectively.
- It throws on a transfer-hook pool. Use [claimCreatorTradingFee2](#claimcreatortradingfee2).
- With a native SOL quote the fee is unwrapped to `receiver` as SOL, so the receiver does not sign. The fee goes through a temporary wrapped SOL account derived from `creator`, so `creator`'s own wrapped SOL account is never touched.

---

### claimCreatorTradingFeeToReceiver

Claims a creator trading fee. If your pool's config key has `creatorTradingFeePercentage` > 0, you can use this function to claim the trading fee for the pool creator.

**Function**

```typescript
claimCreatorTradingFeeToReceiver(
        params: ClaimCreatorTradingFeeToReceiverParams
    ): Promise<{ instructions: Instruction[] }>
```

**Parameters**

```typescript
interface ClaimCreatorTradingFeeToReceiverParams {
    creator: TransactionSigner // The creator of the pool
    payer: TransactionSigner // The payer of the transaction
    pool: Address // The pool address
    maxBaseAmount: bigint // The maximum amount of base tokens to claim
    maxQuoteAmount: bigint // The maximum amount of quote tokens to claim
    receiver: Address // The wallet that will receive the tokens
}
```

**Returns**

- `{ instructions }`. Signers: `creator`, `payer`.

**Example**

```typescript
const { instructions } = await client.creator.claimCreatorTradingFeeToReceiver({
    creator,
    payer,
    pool: poolAddress,
    maxBaseAmount: 1000000000n,
    maxQuoteAmount: 1000000000n,
    receiver: receiver.address,
})
```

**Notes**

- `creator` signs and must be the pool's creator.
- You can indicate maxBaseAmount or maxQuoteAmount to be 0 to not claim Base or Quote tokens respectively.
- Can be used in case the creator is a squad multisig account.
- It throws on a transfer-hook pool. Use [claimCreatorTradingFee2](#claimcreatortradingfee2).
- With a native SOL quote the fee is unwrapped to `receiver` as SOL. The fee goes through a temporary wrapped SOL account derived from `creator`, so `creator`'s own wrapped SOL account is never touched.

---

### claimCreatorTradingFee2

Claims creator trading fees from a transfer-hook pool. This is the transfer-hook variant of `claimCreatorTradingFeeToReceiver`.

**Function**

```typescript
claimCreatorTradingFee2(
        params: ClaimCreatorTradingFeeToReceiverParams
    ): Promise<{ instructions: Instruction[] }>
```

**Parameters**

```typescript
interface ClaimCreatorTradingFeeToReceiverParams {
    creator: TransactionSigner // The creator of the pool
    payer: TransactionSigner // The payer of the transaction
    pool: Address // The pool address
    maxBaseAmount: bigint // The maximum amount of base tokens to claim
    maxQuoteAmount: bigint // The maximum amount of quote tokens to claim
    receiver: Address // The wallet that will receive the tokens
}
```

**Returns**

- `{ instructions }`. Signers: `creator`, `payer`.

**Example**

```typescript
const { instructions } = await client.creator.claimCreatorTradingFee2({
    creator,
    payer,
    pool: poolAddress,
    maxBaseAmount: 1000000000n,
    maxQuoteAmount: 1000000000n,
    receiver: receiver.address,
})
```

**Notes**

- Use this function for transfer-hook pools so the transfer-hook remaining accounts are included in the claim instruction.
- `creator` signs and must be the pool's creator.
- A native SOL quote is handled as in [claimCreatorTradingFeeToReceiver](#claimcreatortradingfeetoreceiver).
- You can set `maxBaseAmount` or `maxQuoteAmount` to 0 to skip claiming that token.

---

### creatorWithdrawSurplus

Withdraws surplus tokens from the pool.

**Function**

```typescript
creatorWithdrawSurplus(
        params: CreatorWithdrawSurplusParams
    ): Promise<{ instructions: Instruction[] }>
```

**Parameters**

```typescript
interface CreatorWithdrawSurplusParams {
    creator: TransactionSigner // The creator of the pool
    pool: Address // The pool address
}
```

**Returns**

- `{ instructions }`. Signer: `creator`.

**Example**

```typescript
const { instructions } = await client.creator.creatorWithdrawSurplus({
    creator,
    pool: poolAddress,
})
```

**Notes**

- `creator` signs and must be the pool's creator.

---

### creatorWithdrawMigrationFee

Withdraws the creator's migration fee from the pool.

**Function**

```typescript
creatorWithdrawMigrationFee(
        params: WithdrawMigrationFeeParams
    ): Promise<{ instructions: Instruction[] }>
```

**Parameters**

```typescript
interface WithdrawMigrationFeeParams {
    pool: Address // The pool address
    sender: TransactionSigner // The wallet that will claim the fee
}
```

**Returns**

- `{ instructions }`. Signer: `sender`.

**Example**

```typescript
const { instructions } = await client.creator.creatorWithdrawMigrationFee({
    pool: poolAddress,
    sender,
})
```

**Notes**

- The sender of the pool must be the same as the creator (`poolCreator`) in the virtual pool.

---

### transferPoolCreator

Transfers the pool creator to a new wallet.

**Function**

```typescript
transferPoolCreator(
        params: TransferPoolCreatorParams
    ): Promise<{ instructions: Instruction[] }>
```

**Parameters**

```typescript
interface TransferPoolCreatorParams {
    pool: Address // The pool address
    creator: TransactionSigner // The current creator of the pool
    newCreator: Address // The new creator of the pool
}
```

**Returns**

- `{ instructions }`. Signer: `creator`.

**Example**

```typescript
const { instructions } = await client.creator.transferPoolCreator({
    pool: poolAddress,
    creator,
    newCreator,
})
```

**Notes**

- The creator of the pool must be the signer of the transaction. The transfer fails from the moment the curve completes until the pool has migrated.

---

## State Functions

### getPoolConfig

Gets all details about the config.

**Function**

```typescript
getPoolConfig(
        configAddress: Address
    ): Promise<PoolConfig | null>
```

**Parameters**

```typescript
configAddress: Address // The address of the config key
```

**Returns**

- A `PoolConfig` object containing the config key details.

**Example**

```typescript
const config = await client.state.getPoolConfig(configAddress)
```

---

### getPoolConfigs

Retrieves all configs.

**Function**

```typescript
getPoolConfigs(): Promise<ProgramAccount<PoolConfig>[]>
```

**Returns**

- An array of configs created by various users.
- Check return type <a href ="https://docs.meteora.ag/developer-guide/guides/dbc/typescript-sdk/sdk-functions#getpoolconfig">here</a>.

**Example**

```typescript
const configs = await client.state.getPoolConfigs()
```

---

### getPoolConfigsByOwner

Retrieves all configs whose `feeClaimer` is a specific wallet.

**Function**

```typescript
getPoolConfigsByOwner(
        owner: Address
    ): Promise<ProgramAccount<PoolConfig>[]>
```

**Parameters**

```typescript
owner: Address // The wallet address, matched against the config's feeClaimer
```

**Returns**

- An array of configs whose `feeClaimer` is the specified wallet.
- Check return type <a href ="https://docs.meteora.ag/developer-guide/guides/dbc/typescript-sdk/sdk-functions#getpoolconfig">here</a>.

**Example**

```typescript
const configs = await client.state.getPoolConfigsByOwner(wallet.address)
```

---

### getPool

Gets the details of a specific pool.

**Function**

```typescript
getPool(
        poolAddress: Address
    ): Promise<VirtualPool | null>
```

**Parameters**

```typescript
poolAddress: Address // The address of the pool
```

**Returns**

- A `VirtualPool` object containing the pool's details under `poolState`, or null if not found. A transfer-hook pool decodes to the same shape.

```typescript
type VolatilityTracker = {
    lastUpdateTimestamp: bigint
    padding: ReadonlyUint8Array
    sqrtPriceReference: bigint
    volatilityAccumulator: bigint
    volatilityReference: bigint
}

type Metrics = {
    totalProtocolBaseFee: bigint
    totalProtocolQuoteFee: bigint
    totalTradingBaseFee: bigint
    totalTradingQuoteFee: bigint
}

type VirtualPool = {
    discriminator: ReadonlyUint8Array
    poolState: {
        volatilityTracker: VolatilityTracker
        config: Address
        creator: Address
        baseMint: Address
        baseVault: Address
        quoteVault: Address
        baseReserve: bigint
        quoteReserve: bigint
        protocolBaseFee: bigint
        protocolQuoteFee: bigint
        partnerBaseFee: bigint
        partnerQuoteFee: bigint
        sqrtPrice: bigint
        activationPoint: bigint
        poolType: number
        isMigrated: number
        isPartnerWithdrawSurplus: number
        isProtocolWithdrawSurplus: number
        migrationProgress: number
        isWithdrawLeftover: number
        isCreatorWithdrawSurplus: number
        migrationFeeWithdrawStatus: number
        metrics: Metrics
        finishCurveTimestamp: bigint
        creatorBaseFee: bigint
        creatorQuoteFee: bigint
        legacyCreationFeeBits: number
        creationFeeBits: number
        hasSwap: number
        protocolLiquidityMigrationFeeBps: number
        protocolMigrationBaseFeeAmount: bigint
        protocolMigrationQuoteFeeAmount: bigint
        // plus padding fields
    }
}
```

**Example**

```typescript
const pool = await client.state.getPool(poolAddress)
```

---

### getPools

Retrieves all pools.

**Function**

```typescript
getPools(): Promise<ProgramAccount<VirtualPool>[]>
```

**Returns**

- An array of all virtual pools created through DBC.
- Check return type of VirtualPool <a href="https://docs.meteora.ag/developer-guide/guides/dbc/typescript-sdk/sdk-functions#getpool">here</a>.

**Example**

```typescript
const pools = await client.state.getPools()
```

---

### getPoolsByConfig

Retrieves all pools by config key address.

**Function**

```typescript
getPoolsByConfig(
        configAddress: Address
    ): Promise<ProgramAccount<VirtualPool>[]>
```

**Parameters**

```typescript
configAddress: Address // The address of the config key
```

**Returns**

- It give all `virtual pools` created with a specific config key.
- Check return type of VirtualPool <a href="https://docs.meteora.ag/developer-guide/guides/dbc/typescript-sdk/sdk-functions#getpool">here</a>.

**Example**

```typescript
const pools = await client.state.getPoolsByConfig(configAddress)
```

---

### getPoolsByCreator

Retrieves all pools by creator address.

**Function**

```typescript
getPoolsByCreator(
        creatorAddress: Address
    ): Promise<ProgramAccount<VirtualPool>[]>
```

**Parameters**

```typescript
creatorAddress: Address // The address of the creator
```

**Returns**

- It give all `virtual pools` created with a specific wallet address.
- Check return type of VirtualPool <a href="https://docs.meteora.ag/developer-guide/guides/dbc/typescript-sdk/sdk-functions#getpool">here</a>.

**Example**

```typescript
const pools = await client.state.getPoolsByCreator(creatorAddress)
```

---

### getPoolByBaseMint

Gets the pool by base mint.

**Function**

```typescript
getPoolByBaseMint(
        baseMint: Address
    ): Promise<ProgramAccount<VirtualPool> | null>
```

**Parameters**

```typescript
baseMint: Address // The address of the base mint
```

**Returns**

- The first matching pool as a `ProgramAccount<VirtualPool>`, with the address in `publicKey` and the `VirtualPool` in `account`, or null if not found.
- Check return type of VirtualPool <a href="https://docs.meteora.ag/developer-guide/guides/dbc/typescript-sdk/sdk-functions#getpool">here</a>.

**Example**

```typescript
const pool = await client.state.getPoolByBaseMint(baseMint)
```

---

### getPoolMigrationQuoteThreshold

Gets the migration quote threshold for a specific pool.

**Function**

```typescript
getPoolMigrationQuoteThreshold(
        poolAddress: Address
    ): Promise<bigint>
```

**Parameters**

```typescript
poolAddress: Address // The address of the pool
```

**Returns**

- A `bigint` representing the migration quote threshold.

**Example**

```typescript
const threshold = await client.state.getPoolMigrationQuoteThreshold(poolAddress)
```

---

### getPoolQuoteTokenCurveProgress

Gets the progress of the curve by comparing current quote reserve to migration threshold.

**Function**

```typescript
getPoolQuoteTokenCurveProgress(
        poolAddress: Address
    ): Promise<number>
```

**Parameters**

```typescript
poolAddress: Address // The address of the pool
```

**Returns**

- A number between 0 and 1 representing the curve progress.

**Example**

```typescript
const progress = await client.state.getPoolQuoteTokenCurveProgress(poolAddress)
```

---

### getPoolBaseTokenCurveProgress

Gets the progress of the curve based on base tokens sold relative to total base tokens available for trading.

**Function**

```typescript
getPoolBaseTokenCurveProgress(
        poolAddress: Address
    ): Promise<number>
```

**Parameters**

```typescript
poolAddress: Address // The address of the pool
```

**Returns**

- A number between 0 and 1 representing the curve progress.

**Example**

```typescript
const progress = await client.state.getPoolBaseTokenCurveProgress(poolAddress)
```

---

### getPoolMetadata

- Gets the metadata for a specific pool.
- Can only be used if metadata is set using <a href ="https://docs.meteora.ag/developer-guide/guides/dbc/typescript-sdk/sdk-functions#createpoolmetadata">createPoolMetadata</a> function.

**Function**

```typescript
getPoolMetadata(
        poolAddress: Address
    ): Promise<VirtualPoolMetadata | null>
```

**Parameters**

```typescript
poolAddress: Address // The address of the pool
```

**Returns**

- The pool's `VirtualPoolMetadata`, or `null` when none was created.

```typescript
type VirtualPoolMetadata = {
    discriminator: ReadonlyUint8Array
    virtualPool: Address
    padding: bigint[]
    name: string
    website: string
    logo: string
}
```

**Example**

```typescript
const metadata = await client.state.getPoolMetadata(poolAddress)
```

---

### getPartnerMetadata

Gets the metadata for a specific partner.

**Function**

```typescript
getPartnerMetadata(
        partnerAddress: Address
    ): Promise<PartnerMetadata | null>
```

**Parameters**

```typescript
partnerAddress: Address // The partner's fee claimer address
```

**Returns**

- The partner's `PartnerMetadata`, or `null` when none was created.

```typescript
type PartnerMetadata = {
    discriminator: ReadonlyUint8Array
    feeClaimer: Address
    padding: bigint[]
    name: string
    website: string
    logo: string
}
```

**Example**

```typescript
const metadata = await client.state.getPartnerMetadata(wallet.address)
```

---

### getDammV1MigrationMetadata

Gets the DAMM V1 migration metadata for a specific pool.

**Function**

```typescript
getDammV1MigrationMetadata(
        poolAddress: Address
    ): Promise<MeteoraDammMigrationMetadata | null>
```

**Parameters**

```typescript
poolAddress: Address // The address of the DBC pool
```

**Returns**

A `MeteoraDammMigrationMetadata` object containing the DAMM V1 migration metadata, or `null` when the pool has none.

```typescript
type MeteoraDammMigrationMetadata = {
    discriminator: ReadonlyUint8Array
    virtualPool: Address
    padding0: ReadonlyUint8Array
    partner: Address
    lpMint: Address
    partnerLockedLiquidity: bigint
    partnerLiquidity: bigint
    creatorLockedLiquidity: bigint
    creatorLiquidity: bigint
    padding1: number
    creatorLockedStatus: number
    partnerLockedStatus: number
    creatorClaimStatus: number
    partnerClaimStatus: number
    padding: ReadonlyUint8Array
}
```

**Example**

```typescript
const metadata = await client.state.getDammV1MigrationMetadata(poolAddress)
```

---

### getTokenBadge

Fetches the DBC token badge for a mint, if one exists.

**Function**

```typescript
getTokenBadge(
        tokenMint: Address
    ): Promise<TokenBadge | null>
```

**Parameters**

```typescript
tokenMint: Address // The quote mint whose badge should be fetched
```

**Returns**

- The `TokenBadge` account, or `null` if no badge exists for that mint.

```typescript
type TokenBadge = {
    discriminator: ReadonlyUint8Array
    tokenMint: Address
    padding: ReadonlyUint8Array
}
```

**Example**

```typescript
const tokenBadge = await client.state.getTokenBadge(quoteMint)
```

---

### isTransferHookConfig

Checks whether a config account is a transfer-hook config.

**Function**

```typescript
isTransferHookConfig(
        configAddress: Address
    ): Promise<boolean>
```

**Parameters**

```typescript
configAddress: Address // The address of the config account
```

**Returns**

- `true` if the account is a `ConfigWithTransferHook`, `false` otherwise or if the account does not exist.

**Example**

```typescript
const isTransferHookConfig =
    await client.state.isTransferHookConfig(configAddress)
```

---

### isTransferHookPool

Checks whether a pool account is a transfer-hook pool.

**Function**

```typescript
isTransferHookPool(
        poolAddress: Address
    ): Promise<boolean>
```

**Parameters**

```typescript
poolAddress: Address // The address of the pool account
```

**Returns**

- `true` if the account is a `TransferHookPool`, `false` otherwise or if the account does not exist.

**Example**

```typescript
const isTransferHookPool = await client.state.isTransferHookPool(poolAddress)
```

---

### getConfigWithTransferHook

Fetches a transfer-hook config account, including its transfer hook program.

**Function**

```typescript
getConfigWithTransferHook(
        configAddress: Address
    ): Promise<ConfigWithTransferHook | null>
```

**Parameters**

```typescript
configAddress: Address // The address of the transfer-hook config account
```

**Returns**

- The `ConfigWithTransferHook` account (`config` and `transferHookProgram`), or `null` if it does not exist.

**Example**

```typescript
const configWithTransferHook =
    await client.state.getConfigWithTransferHook(configAddress)
```

---

### getPoolFeeMetrics

Gets the fee metrics for a specific pool.

**Function**

```typescript
getPoolFeeMetrics(poolAddress: Address): Promise<{
        current: {
            partnerBaseFee: bigint
            partnerQuoteFee: bigint
            creatorBaseFee: bigint
            creatorQuoteFee: bigint
        }
        total: {
            totalTradingBaseFee: bigint
            totalTradingQuoteFee: bigint
        }
    }>
```

**Parameters**

```typescript
poolAddress: Address // The address of the pool
```

**Returns**

- An object containing current and total fee metrics for the pool.

```typescript
{
    current: {
        partnerBaseFee: bigint
        partnerQuoteFee: bigint
        creatorBaseFee: bigint
        creatorQuoteFee: bigint
    }
    total: {
        totalTradingBaseFee: bigint
        totalTradingQuoteFee: bigint
    }
}
```

**Example**

```typescript
const metrics = await client.state.getPoolFeeMetrics(poolAddress)
```

---

### getPoolFeeBreakdown

Gets the fee breakdown for a specific pool.

**Function**

```typescript
getPoolFeeBreakdown(poolAddress: Address): Promise<{
        creator: {
            unclaimedBaseFee: bigint
            unclaimedQuoteFee: bigint
            claimedBaseFee: bigint
            claimedQuoteFee: bigint
            totalBaseFee: bigint
            totalQuoteFee: bigint
        }
        partner: {
            unclaimedBaseFee: bigint
            unclaimedQuoteFee: bigint
            claimedBaseFee: bigint
            claimedQuoteFee: bigint
            totalBaseFee: bigint
            totalQuoteFee: bigint
        }
    }>
```

**Parameters**

```typescript
poolAddress: Address // The address of the pool
```

**Returns**

- An object containing current and total fee breakdown for the pool. The program floors the creator share per swap, so the split of the lifetime totals is an estimate.

```typescript
{
    creator: {
        unclaimedBaseFee: bigint
        unclaimedQuoteFee: bigint
        claimedBaseFee: bigint
        claimedQuoteFee: bigint
        totalBaseFee: bigint
        totalQuoteFee: bigint
    }
    partner: {
        unclaimedBaseFee: bigint
        unclaimedQuoteFee: bigint
        claimedBaseFee: bigint
        claimedQuoteFee: bigint
        totalBaseFee: bigint
        totalQuoteFee: bigint
    }
}
```

**Example**

```typescript
const breakdown = await client.state.getPoolFeeBreakdown(poolAddress)
```

---

### getPoolsFeesByConfig

Gets all fees for pools linked to a specific config key.

**Function**

```typescript
getPoolsFeesByConfig(
        configAddress: Address
    ): Promise<PoolFeeSummary[]>
```

**Parameters**

```typescript
configAddress: Address // The address of the pool config
```

**Returns**

- An array of objects containing quote fee metrics for each pool.

```typescript
type PoolFeeSummary = {
    poolAddress: Address
    partnerBaseFee: bigint
    partnerQuoteFee: bigint
    creatorBaseFee: bigint
    creatorQuoteFee: bigint
    totalTradingBaseFee: bigint
    totalTradingQuoteFee: bigint
}
```

**Example**

```typescript
const fees = await client.state.getPoolsFeesByConfig(configAddress)
```

---

### getPoolsFeesByCreator

Gets all fees for pools linked to a specific creator.

**Function**

```typescript
getPoolsFeesByCreator(
        creatorAddress: Address
    ): Promise<PoolFeeSummary[]>
```

**Parameters**

```typescript
creatorAddress: Address // The address of the creator
```

**Returns**

- An array of objects containing quote fee metrics for each pool.

```typescript
type PoolFeeSummary = {
    poolAddress: Address
    partnerBaseFee: bigint
    partnerQuoteFee: bigint
    creatorBaseFee: bigint
    creatorQuoteFee: bigint
    totalTradingBaseFee: bigint
    totalTradingQuoteFee: bigint
}
```

**Example**

```typescript
const fees = await client.state.getPoolsFeesByCreator(creatorAddress)
```

---

### getPoolConfigWithKind

Fetch a config and say which account variant holds it.

**Function**

```typescript
getPoolConfigWithKind(configAddress: Address): Promise<{
        poolConfig: PoolConfig
        transferHookConfig: ConfigWithTransferHook | null
    } | null>
```

---

### getPoolWithKind

Fetch a pool and say whether it is the transfer-hook variant.

**Function**

```typescript
getPoolWithKind(poolAddress: Address): Promise<{
        virtualPool: VirtualPool
        isTransferHookPool: boolean
    } | null>
```

---

### getPoolSurplus

The surplus split the program pays on partnerWithdrawSurplus and creatorWithdrawSurplus, and whether each side has already withdrawn.

**Function**

```typescript
getPoolSurplus(poolAddress: Address): Promise<{
        total: bigint
        partner: bigint
        creator: bigint
        protocol: bigint
        partnerWithdrawn: boolean
        creatorWithdrawn: boolean
    }>
```

---

## Helper Functions

### deriveDbcPoolAddress

Derives the address of a Dynamic Bonding Curve pool.

**Function**

```typescript
function deriveDbcPoolAddress(
    quoteMint: Address,
    baseMint: Address,
    config: Address
): Promise<Address>
```

**Parameters**

```typescript
quoteMint: Address // The quote mint
baseMint: Address // The base mint
config: Address // The config
```

**Returns**

- The address of the Dynamic Bonding Curve pool.

**Example**

```typescript
const dbcPoolAddress = await deriveDbcPoolAddress(
    address('abcdefghijklmnopqrstuvwxyz1234567890'),
    address('1234567890abcdefghijklmnopqrstuvwxyz'),
    address('config1234567890abcdefghijklmnopqrstuvwxyz')
)
```

---

### deriveDammV1PoolAddress

Derives the address of a DAMM V1 pool.

**Function**

```typescript
function deriveDammV1PoolAddress(
    config: Address,
    tokenAMint: Address,
    tokenBMint: Address
): Promise<Address>
```

**Parameters**

```typescript
config: Address // The DAMM V1 graduation config key (retrievable from the README.md)
tokenAMint: Address // The A token mint
tokenBMint: Address // The B token mint
```

**Returns**

- The address of the DAMM V1 pool.

**Example**

```typescript
const poolConfig = await client.state.getPoolConfig(configAddress)
if (!poolConfig) throw new Error('Config not found')

const dammV1PoolAddress = await deriveDammV1PoolAddress(
    DAMM_V1_MIGRATION_FEE_ADDRESS[poolConfig.migrationFeeOption],
    address('tokenA1234567890abcdefghijklmnopqrstuvwxyz'),
    address('tokenB1234567890abcdefghijklmnopqrstuvwxyz')
)
```

---

### deriveDammV2PoolAddress

Derives the address of a DAMM V2 pool.

**Function**

```typescript
function deriveDammV2PoolAddress(
    config: Address,
    tokenAMint: Address,
    tokenBMint: Address
): Promise<Address>
```

**Parameters**

```typescript
config: Address // The DAMM V2 graduation config key (retrievable from the README.md)
tokenAMint: Address // The A token mint
tokenBMint: Address // The B token mint
```

**Returns**

- The address of the DAMM V2 pool.

**Example**

```typescript
const poolConfig = await client.state.getPoolConfig(configAddress)
if (!poolConfig) throw new Error('Config not found')

const dammV2PoolAddress = await deriveDammV2PoolAddress(
    DAMM_V2_MIGRATION_FEE_ADDRESS[poolConfig.migrationFeeOption],
    address('tokenA1234567890abcdefghijklmnopqrstuvwxyz'),
    address('tokenB1234567890abcdefghijklmnopqrstuvwxyz')
)
```

---

### deriveDbcTokenVaultAddress

Derives the address of a DBC token vault.

**Function**

```typescript
function deriveDbcTokenVaultAddress(
    pool: Address,
    mint: Address
): Promise<Address>
```

**Parameters**

```typescript
pool: Address // The pool address
mint: Address // The mint address
```

**Returns**

- The address of the DBC token vault.

**Example**

```typescript
const dbcTokenVaultAddress = await deriveDbcTokenVaultAddress(
    address('pool1234567890abcdefghijklmnopqrstuvwxyz'),
    address('token1234567890abcdefghijklmnopqrstuvwxyz')
)
```

---

### deriveTokenBadgeAddress

Derives the DBC token badge PDA for a mint. The SDK derives it for a quote mint that is not permissionless-supported, so callers do not pass it to `createConfig` or `createPool`. Use this function with `getTokenBadge` to check that a badge exists.

**Function**

```typescript
function deriveTokenBadgeAddress(tokenMint: Address): Promise<Address>
```

**Parameters**

```typescript
tokenMint: Address // The token mint
```

**Returns**

- The token badge address.

**Example**

```typescript
const tokenBadge = await deriveTokenBadgeAddress(quoteMint)
const badgeAccount = await client.state.getTokenBadge(quoteMint)
```

---

### getCurrentPoint

The current slot, or the block time of the current slot, depending on activationType.

**Function**

```typescript
function getCurrentPoint(
    rpc: DbcRpc,
    activationType: ActivationType
): Promise<bigint>
```

---

### prepareSwapAmountParam

Convert a UI amount to lamports using the mint's on-chain decimals.

**Function**

```typescript
function prepareSwapAmountParam(
    amount: number,
    mintAddress: Address,
    rpc: DbcRpc
): Promise<bigint>
```

---

### deriveBaseKeyForLocker

The base key the program uses for a pool's locker escrow.

**Function**

```typescript
function deriveBaseKeyForLocker(virtualPool: Address): Promise<Address>
```

---

### deriveDammV1MigrationMetadataAddress

The DAMM v1 migration metadata account of a pool.

**Function**

```typescript
function deriveDammV1MigrationMetadataAddress(
    virtualPool: Address
): Promise<Address>
```

---

### deriveDbcEventAuthority

The event authority of the DBC program.

**Function**

```typescript
function deriveDbcEventAuthority(): Promise<Address>
```

---

### deriveDbcPoolAuthority

The pool authority of the DBC program, which owns the pool vaults.

**Function**

```typescript
function deriveDbcPoolAuthority(): Promise<Address>
```

---

### deriveDbcPoolMetadata

The metadata account that `createPoolMetadata` creates for a pool.

**Function**

```typescript
function deriveDbcPoolMetadata(pool: Address): Promise<Address>
```

---

### deriveLockerEscrowAddress

The locker escrow for a base key, see deriveBaseKeyForLocker.

**Function**

```typescript
function deriveLockerEscrowAddress(base: Address): Promise<Address>
```

---

### derivePartnerMetadata

The metadata account that `createPartnerMetadata` creates for a fee claimer.

**Function**

```typescript
function derivePartnerMetadata(feeClaimer: Address): Promise<Address>
```

---

### getTokenBadgeRemainingAccounts

Remaining accounts for the optional DBC token badge (index 0).

**Function**

```typescript
function getTokenBadgeRemainingAccounts(tokenBadge?: Address): AccountMeta[]
```

---

### createSqrtPrices

Q64 sqrt prices of base token prices in quote tokens.

**Function**

```typescript
function createSqrtPrices(
    prices: number[],
    tokenBaseDecimal: TokenDecimal,
    tokenQuoteDecimal: number
): bigint[]
```

---

### getBaseTokenForSwap

Base tokens sold from sqrtStartPrice to sqrtMigrationPrice, rounded up per segment like the program's get_base_token_for_swap.

**Function**

```typescript
function getBaseTokenForSwap(
    sqrtStartPrice: bigint,
    sqrtMigrationPrice: bigint,
    curve: Array<LiquidityDistributionParameters>
): bigint
```

---

### getPriceFromSqrtPrice

Price of one base token in quote tokens: (sqrtPrice / 2^64)^2 \* 10^(baseDecimal - quoteDecimal).

**Function**

```typescript
function getPriceFromSqrtPrice(
    sqrtPrice: bigint,
    tokenBaseDecimal: TokenDecimal,
    tokenQuoteDecimal: number
): Decimal
```

---

### getSqrtPriceFromMarketCap

Q64 sqrt price at which totalSupply base tokens are worth marketCap quote tokens.

**Function**

```typescript
function getSqrtPriceFromMarketCap(
    marketCap: number,
    totalSupply: number,
    tokenBaseDecimal: number,
    tokenQuoteDecimal: number
): bigint
```

---

### getSqrtPriceFromPrice

Q64 sqrt price of a base token price in quote tokens, rounded down.

**Function**

```typescript
function getSqrtPriceFromPrice(
    price: string,
    tokenBaseDecimal: number,
    tokenQuoteDecimal: number
): bigint
```

---

### rateLimiterApplied

Whether the rate limiter applies to a swap right now, for callers who build the swap instruction themselves and have to pass the instructions sysvar.

**Function**

```typescript
function rateLimiterApplied(params: {
    rpc: DbcRpc
    baseFee: BaseFee
    activationType: ActivationType
    activationPoint: bigint
    swapBaseForQuote: boolean
}): Promise<boolean>
```

---

### getSwapQuoteTransferFees

The decoded quote mint, optional base mint and current epoch a swap quote needs. Before the config exists, pass `{ quoteMint, quoteTokenFlag }` as `config`. Empty when the quote mint is SPL Token and no baseMint is given, since neither side can then carry a transfer fee.

**Function**

```typescript
function getSwapQuoteTransferFees(
    rpc: DbcRpc,
    config: Pick<PoolConfig, 'quoteMint' | 'quoteTokenFlag'>,
    options: { baseMint?: Address } = {}
): Promise<QuoteTransferFees>
```

**Returns**

```typescript
type QuoteTransferFees = {
    currentEpoch?: bigint
    baseMint?: Account<Mint> // decoded mint account, as returned by fetchMint
    quoteMint?: Account<Mint> // decoded mint account, as returned by fetchMint
    baseTransferFeeBasisPoints?: number
}
```

Spread the result into `swapQuote2`, `getQuoteFromInputAmount` or `getQuoteFromOutputAmount`. Passing a mint address as `quoteMint` or `baseMint` throws.

---

### getTokenProgram

The token program for a DBC token type or token flag.

**Function**

```typescript
function getTokenProgram(tokenType: TokenType): Address
```

---

### getTokenType

The DBC token type of an existing mint, from the program that owns it.

**Function**

```typescript
function getTokenType(rpc: DbcRpc, tokenMint: Address): Promise<TokenType>
```

---

### bpsToFeeNumerator

Basis points in [0, 10_000] as a fee numerator over FEE_DENOMINATOR.

**Function**

```typescript
function bpsToFeeNumerator(bps: number): bigint
```

---

### convertToLamports

A UI amount in lamports, rounded down. The amount can be a `number`, a string or a `Decimal`.

**Function**

```typescript
function convertToLamports(
    amount: number | string | Decimal,
    tokenDecimal: number
): bigint
```

---

### feeNumeratorToBps

A fee numerator over FEE_DENOMINATOR as basis points, rounded down.

**Function**

```typescript
function feeNumeratorToBps(feeNumerator: bigint): number
```

---

### fromDecimalToBigInt

A Decimal as a bigint, rounded down.

**Function**

```typescript
function fromDecimalToBigInt(value: Decimal): bigint
```

---

## Calculation Functions

### getFeeSchedulerParams

Gets the fee scheduler parameters for a specific pool config.

**Function**

```typescript
function getFeeSchedulerParams(
    startingBaseFeeBps: number,
    endingBaseFeeBps: number,
    baseFeeMode: BaseFeeMode,
    numberOfPeriod: number,
    totalDuration: number
): BaseFee
```

**Parameters**

```typescript
startingBaseFeeBps: number // The starting fee in basis points
endingBaseFeeBps: number // The ending fee in basis points
baseFeeMode: BaseFeeMode // 0: FeeSchedulerLinear, 1: FeeSchedulerExponential
numberOfPeriod: number // The number of periods
totalDuration: number // The total duration of the fee scheduler
```

**Returns**

- A `BaseFee` object containing the calculated fee scheduler parameters.

```typescript
type BaseFee = {
    cliffFeeNumerator: bigint
    firstFactor: number
    secondFactor: bigint
    thirdFactor: bigint
    baseFeeMode: BaseFeeMode
}
```

**Example**

```typescript
const baseFeeParams = getFeeSchedulerParams(
    5000,
    100,
    BaseFeeMode.FeeSchedulerExponential,
    600,
    600
)
```

**Notes**

- The `totalDuration` is the total duration of the fee scheduler. It is in the unit of your `activationType`: slots (about 200 ms each) for `ActivationType.Slot`, seconds for `ActivationType.Timestamp`.
- `startingBaseFeeBps` must always be greater than or equal to `endingBaseFeeBps`. When they are equal, `numberOfPeriod` and `totalDuration` must both be 0.
- `totalDuration` must always be greater than or equal to `numberOfPeriod`.

---

### getRateLimiterParams

Builds rate limiter parameters. Deprecated: the program rejects `BaseFeeMode.RateLimiter` for new configs.

**Function**

```typescript
function getRateLimiterParams(
    baseFeeBps: number,
    feeIncrementBps: number,
    referenceAmount: number,
    maxLimiterDuration: number,
    tokenQuoteDecimal: number,
    activationType: ActivationType
): BaseFee
```

**Parameters**

```typescript
baseFeeBps: number // The base fee in basis points
feeIncrementBps: number // The fee increment in basis points
referenceAmount: number // The reference amount (in terms of quote token)
maxLimiterDuration: number // The max rate limiter duration
tokenQuoteDecimal: number // The quote mint decimals
activationType: ActivationType // The activation type
```

**Returns**

- A `BaseFee` object containing the calculated rate limiter parameters.

```typescript
type BaseFee = {
    cliffFeeNumerator: bigint
    firstFactor: number
    secondFactor: bigint
    thirdFactor: bigint
    baseFeeMode: BaseFeeMode
}
```

**Example**

```typescript
const baseFeeParams = getRateLimiterParams(
    100, // baseFeeBps
    100, // feeIncrementBps
    1, // referenceAmount, 1 SOL
    600, // maxLimiterDuration, 600 slots
    TokenDecimal.NINE,
    ActivationType.Slot
)
```

**Notes**

- Deprecated for new configs and new pools. Existing rate-limiter pools can still be quoted and swapped.
- The `maxLimiterDuration` is the max duration of the rate limiter. It is in the unit of your `activationType`: slots (about 200 ms each) for `ActivationType.Slot`, seconds for `ActivationType.Timestamp`.
- `referenceAmount` must always be greater than 0. It is in quote token units and is converted to the smallest unit with `tokenQuoteDecimal`, so with `TokenDecimal.NINE` a `referenceAmount` of 1 is 1 SOL.
- `baseFeeBps`, `feeIncrementBps` and `maxLimiterDuration` must always be greater than 0.
- `maxLimiterDuration` is at most 108_000 slots or 43_200 seconds.

---

### getDynamicFeeParams

Gets the dynamic fee parameters for a specific pool. Calculated the fee based on the minimum base fee (capped at 20% of base fee). Please note that the maxPriceChangeBps must be less than or equal to 1500 (15%).

**Function**

```typescript
function getDynamicFeeParams(
    baseFeeBps: number,
    maxPriceChangeBps: number = MAX_PRICE_CHANGE_BPS_DEFAULT
): DynamicFeeParameters
```

**Parameters**

```typescript
baseFeeBps: number // The base fee in basis points
maxPriceChangeBps: number // The maximum price change in basis points
```

**Returns**

- A `DynamicFeeParameters` object containing the calculated dynamic fee parameters.

```typescript
type DynamicFeeParameters = {
    binStep: number
    binStepU128: bigint
    filterPeriod: number
    decayPeriod: number
    reductionFactor: number
    maxVolatilityAccumulator: number
    variableFeeControl: number
}
```

**Example**

```typescript
const dynamicFeeParams = getDynamicFeeParams(5000, 1500)
```

---

### getLockedVestingParams

Gets the locked vesting parameters for a specific pool.

**Function**

```typescript
function getLockedVestingParams(
    totalLockedVestingAmount: number,
    numberOfVestingPeriod: number,
    cliffUnlockAmount: number,
    totalVestingDuration: number,
    cliffDurationFromMigrationTime: number,
    tokenBaseDecimal: TokenDecimal
): LockedVestingParameters
```

**Parameters**

```typescript
totalLockedVestingAmount: number // The total locked vesting amount
numberOfVestingPeriod: number // The number of vesting periods
cliffUnlockAmount: number // The amount of tokens that will be unlocked when vesting starts
totalVestingDuration: number // The total vesting duration in seconds
cliffDurationFromMigrationTime: number // The duration of the waiting time before the vesting starts
tokenBaseDecimal: TokenDecimal // The number of decimals for the base token
```

**Returns**

- A `LockedVestingParameters` object containing the calculated locked vesting parameters.

```typescript
type LockedVestingParameters = {
    amountPerPeriod: bigint
    cliffDurationFromMigrationTime: bigint
    frequency: bigint
    numberOfPeriod: bigint
    cliffUnlockAmount: bigint
}
```

**Example**

```typescript
const lockedVestingParams = getLockedVestingParams(
    100000000,
    600,
    1000,
    600,
    600,
    6
)
```

**Notes**

- The `totalVestingDuration` is the total duration of the vesting. It must be calculated in terms of seconds => 1000ms (timestamp).
- `amountPerPeriod` is rounded down to the smallest unit of the token. The remainder is added to `cliffUnlockAmount`.

---

### getQuoteReserveFromNextSqrtPrice

Gets the quote reserve from the next sqrt price instead of getting from the pool state.

**Function**

```typescript
function getQuoteReserveFromNextSqrtPrice(
    nextSqrtPrice: bigint,
    config: Pick<PoolConfig, 'curve' | 'sqrtStartPrice'>
): bigint
```

**Parameters**

```typescript
nextSqrtPrice: bigint // The next sqrt price that you can fetch from swap cpi logs
config: PoolConfig // The pool config
```

**Returns**

- A `bigint` containing the calculated quote reserve.

**Example**

```typescript
const poolConfig = await client.state.getPoolConfig(configAddress)
if (!poolConfig) throw new Error('Config not found')

const quoteReserve = getQuoteReserveFromNextSqrtPrice(
    13663931917038696n,
    poolConfig
)
```

**Notes**

- The `nextSqrtPrice` is the next sqrt price that you can fetch from swap cpi logs.
- The `config` is the pool config that the token pool used to launch.

### calculateFeeSchedulerEndingBaseFeeBps

Ending fee in basis points, using the program's floor(numerator \* 10_000 / FEE_DENOMINATOR).

**Function**

```typescript
function calculateFeeSchedulerEndingBaseFeeBps(
    cliffFeeNumerator: number,
    numberOfPeriod: number,
    periodFrequency: number,
    reductionFactor: number,
    baseFeeMode: BaseFeeMode
): number
```

---

### getBaseFeeParams

Fee scheduler parameters for a new config; RateLimiter is rejected.

**Function**

```typescript
function getBaseFeeParams(baseFeeParams: BaseFeeParams): BaseFee
```

---

### getMigratedPoolFeeParams

Migrated pool fee parameters for a DAMM v2 migration. A fixed MigrationFeeOption uses a preset DAMM v2 config, so the program requires every migrated pool fee field to be zero; Customizable takes migratedPoolFee.

**Function**

```typescript
function getMigratedPoolFeeParams(
    migrationOption: MigrationOption,
    migrationFeeOption: MigrationFeeOption,
    migratedPoolFee?: MigratedPoolFeeConfig
): MigratedPoolFeeResult
```

---

### getMigratedPoolMarketCapFeeSchedulerParams

Build the DAMM v2 market cap fee scheduler for a migrated pool: the fee decays from startingBaseFeeBps to endingBaseFeeBps over numberOfPeriod price steps spanning priceMultiple times the migration price, and expires to the ending fee after schedulerExpirationDuration seconds.

**Function**

```typescript
function getMigratedPoolMarketCapFeeSchedulerParams(
    startingBaseFeeBps: number,
    endingBaseFeeBps: number,
    dammV2BaseFeeMode: DammV2BaseFeeMode,
    numberOfPeriod: number,
    priceMultiple: number,
    schedulerExpirationDuration: number
): MigratedPoolMarketCapFeeSchedulerParameters
```

---

### getStartingBaseFeeBpsFromBaseFeeParams

The fee the pre-migration pool's base fee ends on (`endingFeeBps`, or the rate limiter's `baseFeeBps`). It scales the pool's own dynamic fee; the migrated pool's fee comes from the migrated pool fee parameters.

**Function**

```typescript
function getStartingBaseFeeBpsFromBaseFeeParams(
    baseFeeParams: BaseFeeParams
): number
```

---

### getCurveBreakdown

Split a migration quote threshold across the curve segments. A segment holds L \* (√P_upper - √P_lower) quote, rounded up like the program. Segments past the threshold get zero, and finalSqrtPrice is where the threshold is reached.

**Function**

```typescript
function getCurveBreakdown(
    migrationQuoteThreshold: bigint,
    sqrtStartPrice: bigint,
    curve: Array<LiquidityDistributionParameters>
): {
    segmentAmounts: bigint[]
    finalSqrtPrice: bigint
    totalAmount: bigint
}
```

---

### getMigrationBaseToken

Get the base token for migration

**Function**

```typescript
function getMigrationBaseToken(
    migrationQuoteAmount: bigint,
    sqrtMigrationPrice: bigint,
    migrationOption: MigrationOption,
    migratedCollectFeeMode: MigratedCollectFeeMode = MigratedCollectFeeMode.QuoteToken
): bigint
```

---

### getMigrationQuoteAmountFromThreshold

Get the quote amount a migration threshold deposits into the migrated pool

**Function**

```typescript
function getMigrationQuoteAmountFromThreshold(
    migrationQuoteThreshold: bigint,
    migrationFeePercentage: number
): bigint
```

---

### getMigrationThresholdPrice

The sqrt price at which the curve has taken migrationThreshold quote, the program's get_migration_threshold_price (Rounding::Up per segment).

**Function**

```typescript
function getMigrationThresholdPrice(
    migrationThreshold: bigint,
    sqrtStartPrice: bigint,
    curve: Array<LiquidityDistributionParameters>
): bigint
```

---

### getPercentageSupplyOnMigration

Percentage of the supply on migration for a market cap pair, with the migration fee taken off the deposit. `migrationFeePercentage` defaults to 0.

**Function**

```typescript
function getPercentageSupplyOnMigration(
    initialMarketCap: Decimal,
    migrationMarketCap: Decimal,
    lockedVesting: LockedVestingParameters,
    totalLeftover: bigint,
    totalTokenSupply: bigint,
    migrationFeePercentage?: number
): number
```

---

### getTransferFeeMigrationPositionSplit

Liquidity moved into the second DAMM v2 position on a transfer-fee migration. The percentage is the configured share, not the sum of the rounded liquidity buckets.

**Function**

```typescript
function getTransferFeeMigrationPositionSplit(params: {
    distributableLiquidity: bigint
    partnerLiquidityPercentage: number
    partnerPermanentLockedLiquidityPercentage: number
    partnerVestingPercentage: number
}): TransferFeeMigrationPositionSplit
```

---

### getProtocolMigrationFee

Calculates the protocol migration fee for both base and quote tokens.

**Function**

```typescript
function getProtocolMigrationFee(
    depositBaseAmount: bigint,
    depositQuoteAmount: bigint,
    migrationSqrtPrice: bigint,
    migrationFeeBps: number,
    migrationOption: MigrationOption,
    migratedCollectFeeMode: MigratedCollectFeeMode = MigratedCollectFeeMode.QuoteToken
): [bigint, bigint]
```

---

### getSwapAmountWithBuffer

Get the swap amount with buffer

**Function**

```typescript
function getSwapAmountWithBuffer(
    swapBaseAmount: bigint,
    sqrtStartPrice: bigint,
    curve: Array<LiquidityDistributionParameters>
): bigint
```

---

### getTokenomics

Supply split for a market cap pair: bonding curve, migration, leftover and locked vesting.

**Function**

```typescript
function getTokenomics(
    initialMarketCap: Decimal,
    migrationMarketCap: Decimal,
    totalLockedVestingAmount: bigint,
    totalLeftover: bigint,
    totalTokenSupply: bigint
): {
    bondingCurveSupply: bigint
    migrationSupply: bigint
    leftoverSupply: bigint
    lockedVestingSupply: bigint
}
```

---

### getTotalSupplyFromCurve

Get the total supply from curve

**Function**

```typescript
function getTotalSupplyFromCurve(
    migrationQuoteThreshold: bigint,
    sqrtStartPrice: bigint,
    curve: Array<LiquidityDistributionParameters>,
    lockedVesting: LockedVestingParameters,
    migrationOption: MigrationOption,
    leftover: bigint,
    migrationFeePercent: number,
    migratedCollectFeeMode: MigratedCollectFeeMode = MigratedCollectFeeMode.QuoteToken
): bigint
```

---

### calculateLockedLiquidityBpsAtTime

Calculate the locked liquidity BPS at a given time (in seconds) after migration

**Function**

```typescript
function calculateLockedLiquidityBpsAtTime(
    partnerPermanentLockedLiquidityPercentage: number,
    creatorPermanentLockedLiquidityPercentage: number,
    partnerLiquidityVestingInfo: LiquidityVestingInfoParameters | undefined,
    creatorLiquidityVestingInfo: LiquidityVestingInfoParameters | undefined,
    elapsedSeconds: number
): number
```

---

### getLiquidityVestingInfoParams

Liquidity vesting parameters for a config. `frequency` is `totalDuration / numberOfPeriods`, rounded down. When `vestingPercentage` is 0, every other argument must be 0.

**Function**

```typescript
function getLiquidityVestingInfoParams(
    vestingPercentage: number,
    bpsPerPeriod: number,
    numberOfPeriods: number,
    cliffDurationFromMigrationTime: number,
    totalDuration: number
): LiquidityVestingInfoParameters
```

---

### getTotalVestingAmount

Get the total vesting amount

**Function**

```typescript
function getTotalVestingAmount(lockedVesting: LockedVestingParameters): bigint
```

---

### getVestingLockedLiquidityBpsAtNSeconds

Calculate the locked liquidity BPS for a single vesting info at a given time.

**Function**

```typescript
function getVestingLockedLiquidityBpsAtNSeconds(
    vestingInfo: LiquidityVestingInfoParameters | undefined,
    nSeconds: number
): number
```

---

### getSurplusBreakdown

The surplus the program pays out once the curve is complete: the quote reserve above the migration threshold. Partner and creator share PARTNER_AND_CREATOR_SURPLUS_SHARE percent of it, split by the creator trading fee percentage with the creator rounded down, and the protocol keeps the rest. Every amount is zero before the curve completes.

**Function**

```typescript
function getSurplusBreakdown(
    quoteReserve: bigint,
    migrationQuoteThreshold: bigint,
    creatorTradingFeePercentage: number
): { total: bigint; partner: bigint; creator: bigint; protocol: bigint }
```

---

## Quote Functions

### calculateTransferFeeExcludedAmount

The amount received after the transfer fee and the fee; spl-token-2022's calculate_fee.

**Function**

```typescript
function calculateTransferFeeExcludedAmount(
    transferFee: EpochTransferFee | null,
    includedAmount: bigint
): TransferFeeAmount
```

---

### calculateTransferFeeIncludedAmount

The amount to send so that excludedAmount arrives after the transfer fee, and the fee; the program's calculate_transfer_fee_included_amount.

**Function**

```typescript
function calculateTransferFeeIncludedAmount(
    transferFee: EpochTransferFee | null,
    excludedAmount: bigint
): TransferFeeAmount
```

---

### isZeroTransferFee

Token-2022 charges min(amount \* bps / 10_000, maximumFee), so either being zero means no fee.

**Function**

```typescript
function isZeroTransferFee(transferFee: EpochTransferFee | null): boolean
```

---

### resolveSwapTransferFees

The transfer fees on the input and output side of a swap. The base fee comes from baseMint, then baseTransferFeeBasisPoints, then the config; the quote fee has to come from the quote mint account.

**Function**

```typescript
function resolveSwapTransferFees(
    config: Pick<
        QuotePoolConfig,
        | 'quoteTokenFlag'
        | 'quoteMint'
        | 'transferFeeFlag'
        | 'transferFeeBasisPoints'
    >,
    swapBaseForQuote: boolean,
    transferFees?: QuoteTransferFees
): { input: EpochTransferFee | null; output: EpochTransferFee | null }
```

---

## Validation Functions

### validateCompoundingFeeBps

Whether `compoundingFeeBps` fits the collect fee mode: 0 to 10_000 for `Compounding`, and 0 for any other mode.

**Function**

```typescript
function validateCompoundingFeeBps(
    collectFeeMode: number,
    compoundingFeeBps: number
): boolean
```

---

### validateConfigParameters

Validate config parameters and throw the first actionable error encountered.

**Function**

```typescript
function validateConfigParameters(
    configParam: Omit<
        CreateConfigParams,
        'config' | 'feeClaimer' | 'quoteMint' | 'payer' | 'tokenBadge'
    >,
    options: {
        isTransferHook?: boolean
        transferHookProgram?: Address
        transferFeeParameters?: TransferFeeParameters | null
        quoteMintHasTransferFee?: boolean
        quoteEpochTransferFee?: EpochTransferFee | null
        feeClaimer?: Address
    } = {}
): void
```

---

### validateMigratedPoolFee

Whether the migrated pool fee fields are valid for the migration option and migration fee option, the way the program checks them. A fixed migration fee option requires every field to be zero or its default.

**Function**

```typescript
function validateMigratedPoolFee(
    migratedPoolFee: MigratedPoolFee,
    migrationOption?: MigrationOption,
    migrationFeeOption?: MigrationFeeOption,
    migratedPoolMarketCapFeeSchedulerParams?: MigratedPoolMarketCapFeeSchedulerParameters,
    compoundingFeeBps?: number,
    migratedPoolBaseFeeMode: DammV2BaseFeeMode = DammV2BaseFeeMode.FeeTimeSchedulerLinear
): boolean
```

---

### validateTransferFeeParameters

Check createConfig2 transfer fee parameters the way the program does. feeClaimer, when given, must not be the default pubkey for a partner authority.

**Function**

```typescript
function validateTransferFeeParameters(
    transferFeeParameters: TransferFeeParameters,
    tokenType: number,
    feeClaimer?: Address
): void
```

---

## Math Functions

Ports of the program's curve, fee and swap math (dynamic-bonding-curve 0.2.2), published as `@meteora-ag/dynamic-bonding-curve-sdk/math`:

```typescript
import {
    getFeeMode,
    getSwapResultFromExactInput,
} from '@meteora-ag/dynamic-bonding-curve-sdk/math'
```

`isZeroTransferFee`, `resolveSwapTransferFees`, `calculateTransferFeeExcludedAmount` and `calculateTransferFeeIncludedAmount` are exported from both entries and documented under [Quote Functions](#quote-functions).

### calculateBaseToQuoteFromAmountIn

Quote received for amountIn base, walking the curve down from currentSqrtPrice.

**Function**

```typescript
function calculateBaseToQuoteFromAmountIn(
    configState: Curve,
    currentSqrtPrice: bigint,
    amountIn: bigint
): SwapAmount
```

---

### calculateBaseToQuoteFromAmountOut

Base needed for outAmount quote, walking the curve down from currentSqrtPrice.

**Function**

```typescript
function calculateBaseToQuoteFromAmountOut(
    configState: Curve,
    currentSqrtPrice: bigint,
    outAmount: bigint
): SwapAmountFromOutput
```

---

### calculateQuoteToBaseFromAmountIn

Base received for amountIn quote, walking the curve up to stopSqrtPrice.

**Function**

```typescript
function calculateQuoteToBaseFromAmountIn(
    configState: Pick<QuotePoolConfig, 'curve'>,
    currentSqrtPrice: bigint,
    amountIn: bigint,
    stopSqrtPrice: bigint
): SwapAmount
```

---

### calculateQuoteToBaseFromAmountOut

Quote needed for outAmount base, walking the curve up from currentSqrtPrice.

**Function**

```typescript
function calculateQuoteToBaseFromAmountOut(
    configState: Pick<QuotePoolConfig, 'curve'>,
    currentSqrtPrice: bigint,
    outAmount: bigint
): SwapAmountFromOutput
```

---

### getSwapResult

Deprecated: use [swapQuote2](#swapquote2). The legacy swap result shape, derived like the program's SwapResult2::get_swap_result. `eligibleForFirstSwapWithMinFee` is applied as given.

**Function**

```typescript
function getSwapResult(
    virtualPool: QuoteVirtualPool,
    config: QuotePoolConfig,
    amountIn: bigint,
    feeMode: FeeMode,
    tradeDirection: TradeDirection,
    currentPoint: bigint,
    eligibleForFirstSwapWithMinFee: boolean
): SwapResult
```

---

### getSwapResultFromExactInput

The program's get_swap_result_from_exact_input. `eligibleForFirstSwapWithMinFee` is applied as given, so gate it the way `swapQuote2` does: `enableFirstSwapWithMinFee` set on the config, no referral, and the pool has not swapped.

**Function**

```typescript
function getSwapResultFromExactInput(
    virtualPool: QuoteVirtualPool,
    config: QuotePoolConfig,
    amountIn: bigint,
    feeMode: FeeMode,
    tradeDirection: TradeDirection,
    currentPoint: bigint,
    eligibleForFirstSwapWithMinFee: boolean
): SwapResult2
```

---

### getSwapResultFromExactOutput

The program's get_swap_result_from_exact_output. `eligibleForFirstSwapWithMinFee` is applied as given, so gate it the way `swapQuote2` does: `enableFirstSwapWithMinFee` set on the config, no referral, and the pool has not swapped.

**Function**

```typescript
function getSwapResultFromExactOutput(
    virtualPool: QuoteVirtualPool,
    config: QuotePoolConfig,
    amountOut: bigint,
    feeMode: FeeMode,
    tradeDirection: TradeDirection,
    currentPoint: bigint,
    eligibleForFirstSwapWithMinFee: boolean
): SwapResult2
```

---

### getSwapResultFromPartialInput

The program's get_swap_result_from_partial_input. `eligibleForFirstSwapWithMinFee` is applied as given, so gate it the way `swapQuote2` does: `enableFirstSwapWithMinFee` set on the config, no referral, and the pool has not swapped.

**Function**

```typescript
function getSwapResultFromPartialInput(
    virtualPool: QuoteVirtualPool,
    config: QuotePoolConfig,
    amountIn: bigint,
    feeMode: FeeMode,
    tradeDirection: TradeDirection,
    currentPoint: bigint,
    eligibleForFirstSwapWithMinFee: boolean
): SwapResult2
```

---

### getInitialLiquidityFromDeltaQuote

`L = Δb / (√P_upper - √P_lower)`, rounded down, bounded by u128.

**Function**

```typescript
function getInitialLiquidityFromDeltaQuote(
    quoteAmount: bigint,
    sqrtMinPrice: bigint,
    sqrtPrice: bigint
): bigint
```

---

### getInitialLiquidityFromDeltaBase

`L = Δa * √P_lower * √P_upper / (√P_upper - √P_lower)`, rounded down.

**Function**

```typescript
function getInitialLiquidityFromDeltaBase(
    baseAmount: bigint,
    sqrtMaxPrice: bigint,
    sqrtPrice: bigint
): bigint
```

---

### getDeltaAmountBaseUnsigned

`Δa = L * (√P_upper - √P_lower) / (√P_upper * √P_lower)`, bounded by u64.

**Function**

```typescript
function getDeltaAmountBaseUnsigned(
    lowerSqrtPrice: bigint,
    upperSqrtPrice: bigint,
    liquidity: bigint,
    round: Rounding
): bigint
```

---

### getDeltaAmountBaseUnsigned256

`Δa = L * (√P_upper - √P_lower) / (√P_upper * √P_lower)`, unbounded.

**Function**

```typescript
function getDeltaAmountBaseUnsigned256(
    lowerSqrtPrice: bigint,
    upperSqrtPrice: bigint,
    liquidity: bigint,
    round: Rounding
): bigint
```

---

### getDeltaAmountQuoteUnsigned

`Δb = L * (√P_upper - √P_lower)`, bounded by u64.

**Function**

```typescript
function getDeltaAmountQuoteUnsigned(
    lowerSqrtPrice: bigint,
    upperSqrtPrice: bigint,
    liquidity: bigint,
    round: Rounding
): bigint
```

---

### getDeltaAmountQuoteUnsigned256

`Δb = L * (√P_upper - √P_lower)`, unbounded.

**Function**

```typescript
function getDeltaAmountQuoteUnsigned256(
    lowerSqrtPrice: bigint,
    upperSqrtPrice: bigint,
    liquidity: bigint,
    round: Rounding
): bigint
```

---

### getNextSqrtPriceFromInput

Next sqrt price after amountIn of base (baseForQuote) or quote enters the segment.

**Function**

```typescript
function getNextSqrtPriceFromInput(
    sqrtPrice: bigint,
    liquidity: bigint,
    amountIn: bigint,
    baseForQuote: boolean
): bigint
```

---

### getNextSqrtPriceFromOutput

Next sqrt price after amountOut of quote (baseForQuote) or base leaves the segment.

**Function**

```typescript
function getNextSqrtPriceFromOutput(
    sqrtPrice: bigint,
    liquidity: bigint,
    amountOut: bigint,
    baseForQuote: boolean
): bigint
```

---

### getNextSqrtPriceFromQuoteAmountOutRoundingDown

`√P' = √P - ceil(Δy / L)`

**Function**

```typescript
function getNextSqrtPriceFromQuoteAmountOutRoundingDown(
    sqrtPrice: bigint,
    liquidity: bigint,
    amount: bigint
): bigint
```

---

### getNextSqrtPriceFromBaseAmountOutRoundingUp

`√P' = √P * L / (L - Δx * √P)`, rounded up.

**Function**

```typescript
function getNextSqrtPriceFromBaseAmountOutRoundingUp(
    sqrtPrice: bigint,
    liquidity: bigint,
    amount: bigint
): bigint
```

---

### getNextSqrtPriceFromBaseAmountInRoundingUp

`√P' = √P * L / (L + Δx * √P)`, rounded up so an exact output is met and an exact input does not move the price further than necessary.

**Function**

```typescript
function getNextSqrtPriceFromBaseAmountInRoundingUp(
    sqrtPrice: bigint,
    liquidity: bigint,
    amount: bigint
): bigint
```

---

### getNextSqrtPriceFromQuoteAmountInRoundingDown

`√P' = √P + Δy / L`, rounded down so an exact output is met and an exact input does not move the price further than necessary.

**Function**

```typescript
function getNextSqrtPriceFromQuoteAmountInRoundingDown(
    sqrtPrice: bigint,
    liquidity: bigint,
    amount: bigint
): bigint
```

---

### getFeeMode

Which side of a swap the fee is taken from; the program's FeeMode::get_fee_mode.

**Function**

```typescript
function getFeeMode(
    collectFeeMode: CollectFeeMode,
    tradeDirection: TradeDirection,
    hasReferral: boolean
): FeeMode
```

---

### getMinBaseFeeNumerator

The minimum base fee numerator of the pool fees; the program's PoolFeesConfig::get_min_base_fee_numerator. A swap that is eligible for the first-swap minimum fee pays it.

**Function**

```typescript
function getMinBaseFeeNumerator(poolFees: QuotePoolFees): bigint
```

---

### getTotalFeeNumeratorFromIncludedFeeAmount

Base plus dynamic fee numerator for an amount that includes the fee.

**Function**

```typescript
function getTotalFeeNumeratorFromIncludedFeeAmount(
    poolFees: QuotePoolFees,
    volatilityTracker: QuoteVolatilityTracker,
    currentPoint: bigint,
    activationPoint: bigint,
    includedFeeAmount: bigint,
    tradeDirection: TradeDirection
): bigint
```

---

### getTotalFeeNumeratorFromExcludedFeeAmount

Base plus dynamic fee numerator for an amount that excludes the fee.

**Function**

```typescript
function getTotalFeeNumeratorFromExcludedFeeAmount(
    poolFees: QuotePoolFees,
    volatilityTracker: QuoteVolatilityTracker,
    currentPoint: bigint,
    activationPoint: bigint,
    excludedFeeAmount: bigint,
    tradeDirection: TradeDirection
): bigint
```

---

### getTotalFeeNumerator

Base plus dynamic fee numerator, capped at MAX_FEE_NUMERATOR.

**Function**

```typescript
function getTotalFeeNumerator(
    baseFeeNumerator: bigint,
    dynamicFee: QuoteDynamicFee,
    volatilityTracker: QuoteVolatilityTracker
): bigint
```

---

### getFeeOnAmount

Take the fee out of an amount and split it; the program's get_fee_on_amount.

**Function**

```typescript
function getFeeOnAmount(
    tradeFeeNumerator: bigint,
    amount: bigint,
    hasReferral: boolean
): FeeOnAmountResult
```

---

### splitFees

[trading fee, protocol fee, referral fee]: the protocol takes PROTOCOL_FEE_PERCENT of the fee and the referrer HOST_FEE_PERCENT of that, both rounded down.

**Function**

```typescript
function splitFees(
    feeAmount: bigint,
    hasReferral: boolean
): [bigint, bigint, bigint]
```

---

### getExcludedFeeAmount

[amount after the fee, fee], with the fee rounded up; the program's PoolFeesConfig::get_excluded_fee_amount.

**Function**

```typescript
function getExcludedFeeAmount(
    tradeFeeNumerator: bigint,
    includedFeeAmount: bigint
): [bigint, bigint]
```

---

### getIncludedFeeAmount

[amount before the fee, fee], rounded up and bounded by u64; the program's PoolFeesConfig::get_included_fee_amount.

**Function**

```typescript
function getIncludedFeeAmount(
    tradeFeeNumerator: bigint,
    excludedFeeAmount: bigint
): [bigint, bigint]
```

---

### pow

Q64 power, matching the program. A base at or above 1 is inverted through u128::MAX so each multiplication stays inside u128.

**Function**

```typescript
function pow(base: bigint, exponent: bigint, scaling: boolean = true): bigint
```

---

### mulDiv

(x \* y) / denominator with the given rounding; the program's mul_div.

**Function**

```typescript
function mulDiv(
    x: bigint,
    y: bigint,
    denominator: bigint,
    rounding: Rounding
): bigint
```

---

### toNumerator

bps \* feeDenominator / 10_000, rounded down; the program's to_numerator.

**Function**

```typescript
function toNumerator(bps: bigint, feeDenominator: bigint): bigint
```

---

### sqrt

Integer square root by Newton's method, rounded down; the program's sqrt_u256.

**Function**

```typescript
function sqrt(value: bigint): bigint
```

---

### getBaseTransferFee

A DBC base mint's fee has no cap, so the config only stores the basis points.

**Function**

```typescript
function getBaseTransferFee(
    transferFeeBasisPoints: number
): EpochTransferFee | null
```

---

### getEpochTransferFee

The mint's transfer fee in currentEpoch, or null when the mint has no TransferFeeConfig.

**Function**

```typescript
function getEpochTransferFee(
    mint: Account<Mint>,
    currentEpoch: bigint
): EpochTransferFee | null
```

---

### getBaseFeeHandler

The handler for a base fee config. The factors are the scheduler's numberOfPeriod, periodFrequency and reductionFactor, or the rate limiter's feeIncrementBps, maxLimiterDuration and referenceAmount.

**Function**

```typescript
function getBaseFeeHandler(
    cliffFeeNumerator: bigint,
    firstFactor: number,
    secondFactor: bigint,
    thirdFactor: bigint,
    baseFeeMode: BaseFeeMode
): BaseFeeHandler
```

---

### isDynamicFeeEnabled

Whether the dynamic fee is initialized.

**Function**

```typescript
function isDynamicFeeEnabled(dynamicFee: QuoteDynamicFee): boolean
```

---

### getVariableFeeNumerator

`((volatility_accumulator * bin_step)^2 * variable_fee_control + 99_999_999_999) / 100_000_000_000`, or 0 when the dynamic fee is not initialized.

**Function**

```typescript
function getVariableFeeNumerator(
    dynamicFee: QuoteDynamicFee,
    volatilityTracker: QuoteVolatilityTracker
): bigint
```

---

### getFeeSchedulerMinBaseFeeNumerator

The fee after every period has elapsed.

**Function**

```typescript
function getFeeSchedulerMinBaseFeeNumerator(
    cliffFeeNumerator: bigint,
    numberOfPeriod: number,
    reductionFactor: bigint,
    feeSchedulerMode: BaseFeeMode
): bigint
```

---

### getBaseFeeNumeratorByPeriod

The fee in a period, which stops decaying after numberOfPeriod.

**Function**

```typescript
function getBaseFeeNumeratorByPeriod(
    cliffFeeNumerator: bigint,
    numberOfPeriod: number,
    period: bigint,
    reductionFactor: bigint,
    feeSchedulerMode: BaseFeeMode
): bigint
```

---

### getFeeNumeratorOnLinearFeeScheduler

`fee = cliff_fee_numerator - period * reduction_factor`

**Function**

```typescript
function getFeeNumeratorOnLinearFeeScheduler(
    cliffFeeNumerator: bigint,
    reductionFactor: bigint,
    period: number
): bigint
```

---

### getFeeNumeratorOnExponentialFeeScheduler

`fee = cliff_fee_numerator * (1 - reduction_factor / 10_000)^period` in Q64

**Function**

```typescript
function getFeeNumeratorOnExponentialFeeScheduler(
    cliffFeeNumerator: bigint,
    reductionFactor: bigint,
    period: number
): bigint
```

---

### getBaseFeeNumerator

The fee at currentPoint, with period = (currentPoint - activationPoint) / periodFrequency.

**Function**

```typescript
function getBaseFeeNumerator(
    cliffFeeNumerator: bigint,
    numberOfPeriod: number,
    periodFrequency: bigint,
    reductionFactor: bigint,
    feeSchedulerMode: BaseFeeMode,
    currentPoint: bigint,
    activationPoint: bigint
): bigint
```

---

### isRateLimiterApplied

The rate limiter only applies to quote-to-base swaps inside maxLimiterDuration after activation.

**Function**

```typescript
function isRateLimiterApplied(
    currentPoint: bigint,
    activationPoint: bigint,
    tradeDirection: TradeDirection,
    maxLimiterDuration: bigint,
    referenceAmount: bigint,
    feeIncrementBps: bigint
): boolean
```

---

### isZeroRateLimiter

Whether the reference amount, maximum limiter duration and fee increment are all zero.

**Function**

```typescript
function isZeroRateLimiter(
    referenceAmount: bigint,
    maxLimiterDuration: bigint,
    feeIncrementBps: bigint
): boolean
```

---

### isNonZeroRateLimiter

Whether the reference amount, maximum limiter duration and fee increment are all non-zero.

**Function**

```typescript
function isNonZeroRateLimiter(
    referenceAmount: bigint,
    maxLimiterDuration: bigint,
    feeIncrementBps: bigint
): boolean
```

---

### getMaxIndex

Number of fee increments between the cliff fee and MAX_FEE_NUMERATOR.

**Function**

```typescript
function getMaxIndex(cliffFeeNumerator: bigint, feeIncrementBps: bigint): bigint
```

---

### getCheckedAmounts

The amounts at which the fee reaches its maximum: [excluded fee amount, included fee amount, whether the included amount overflowed u64].

**Function**

```typescript
function getCheckedAmounts(
    cliffFeeNumerator: bigint,
    referenceAmount: bigint,
    feeIncrementBps: bigint
): [bigint, bigint, boolean]
```

---

### getFeeNumeratorFromExcludedAmount

Fee numerator for an amount that excludes the fee. The included amount is recovered from the excluded one, so this is not exact; the program only requires the result to be at or above the cliff fee, and it leaves out the dynamic fee.

**Function**

```typescript
function getFeeNumeratorFromExcludedAmount(
    cliffFeeNumerator: bigint,
    referenceAmount: bigint,
    feeIncrementBps: bigint,
    excludedFeeAmount: bigint
): bigint
```

---

### getRateLimiterExcludedFeeAmount

Amount after the rate limiter fee for an amount that includes it.

**Function**

```typescript
function getRateLimiterExcludedFeeAmount(
    cliffFeeNumerator: bigint,
    referenceAmount: bigint,
    feeIncrementBps: bigint,
    includedFeeAmount: bigint
): bigint
```

---

### getMaxOutAmountWithMinBaseFee

The output of a swap of exactly the reference amount, which pays the cliff fee.

**Function**

```typescript
function getMaxOutAmountWithMinBaseFee(
    cliffFeeNumerator: bigint,
    referenceAmount: bigint,
    feeIncrementBps: bigint
): bigint
```

---

### liveCurve

The points of a stored curve up to the first zero point. `PoolConfig.curve` holds 20 entries and the unused ones are zero; the program stops at the first of them.

**Function**

```typescript
function liveCurve<T extends { sqrtPrice: bigint; liquidity: bigint }>(
    curve: T[]
): T[]
```

---

### getFeeNumeratorFromIncludedAmount

Fee numerator for an amount that includes the fee. Each whole reference amount above the first pays one more fee increment, up to the maximum fee.

**Function**

```typescript
function getFeeNumeratorFromIncludedAmount(
    cliffFeeNumerator: bigint,
    referenceAmount: bigint,
    feeIncrementBps: bigint,
    includedFeeAmount: bigint
): bigint
```

---
