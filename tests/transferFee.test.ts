import { generateKeyPairSigner, type Account } from '@solana/kit'
import { fetchMint, type Mint } from '@solana-program/token-2022'
import { expect, test, describe } from 'vitest'
import {
    constantProductBaseFromQuote,
    getMigrationBaseToken,
    getMigrationDepositAmounts,
    getTransferFeeMigrationPositionSplit,
    validateCompoundingMigrationDeposit,
    getMigrationThresholdPrice,
} from '../src/helpers/migration'
import {
    buildCurve,
    calculateTransferFeeExcludedAmount,
    calculateTransferFeeIncludedAmount,
    DEFAULT_ADDRESS,
    DynamicBondingCurveClient,
    getSwapQuoteTransferFees,
    MigratedCollectFeeMode,
    MigratedTransferFeeAuthorityOption,
    MigrationFeeOption,
    MigrationOption,
    TokenAuthorityOption,
    TokenType,
    TransferFeeWithheldAuthority,
    isZeroTransferFee,
    resolveSwapTransferFees,
    validateConfigParameters,
    validateTransferFeeParameters,
    type LockedVestingParams,
    type MigratedPoolFeeConfig,
    type PoolConfig,
    type QuotePoolConfig,
    type QuoteVirtualPool,
    SwapMode,
} from '../src'
import { MAX_BASE_TRANSFER_FEE_BPS, U64_MAX } from '../src/constants'
import { swapQuoteExactIn } from '../src/math/swapQuote'
import { buildTransferFeeQuoteCurveConfig } from './utils/common'
import { curveBaseParams } from './utils/curve'
import { createSvmRpc } from './utils/rpc'
import { createAndFundWallet, initializeSVM } from './utils/svm'
import { createTransferFeeQuoteMint } from './utils/tokenBadgeFlow'

const baseCurve = buildTransferFeeQuoteCurveConfig()
const feeClaimer = (await generateKeyPairSigner()).address
const leftoverReceiver = (await generateKeyPairSigner()).address

describe('transfer fee math', () => {
    const transferFee = {
        transferFeeBasisPoints: 100,
        maximumFee: U64_MAX,
    }

    test('excludes the fee from an included amount', () => {
        const result = calculateTransferFeeExcludedAmount(
            transferFee,
            1_000_000n
        )
        expect(result.transferFee).toBe(10_000n)
        expect(result.amount).toBe(990_000n)
    })

    test('caps the fee at maximumFee', () => {
        const result = calculateTransferFeeExcludedAmount(
            { transferFeeBasisPoints: 100, maximumFee: 1n },
            1_000_000n
        )
        expect(result.transferFee).toBe(1n)
        expect(result.amount).toBe(999_999n)
    })

    test('grosses an excluded amount back up and verifies the inverse', () => {
        const excluded = calculateTransferFeeExcludedAmount(
            transferFee,
            1_000_000n
        )
        const included = calculateTransferFeeIncludedAmount(
            transferFee,
            excluded.amount
        )
        expect(included.transferFee).toBe(excluded.transferFee)
        const checked = calculateTransferFeeExcludedAmount(
            transferFee,
            included.amount
        )
        expect(checked.amount).toBe(excluded.amount)
    })

    test('rejects an included amount above u64', () => {
        expect(() =>
            calculateTransferFeeIncludedAmount(transferFee, U64_MAX)
        ).toThrow('Math operation overflow')
        expect(() =>
            calculateTransferFeeIncludedAmount(
                { transferFeeBasisPoints: 10_000, maximumFee: 1n },
                U64_MAX
            )
        ).toThrow('Math operation overflow')
    })

    test('treats a zero maximum fee as no fee', () => {
        const amount = 1_000_000n
        const transferFee = {
            transferFeeBasisPoints: 100,
            maximumFee: 0n,
        }
        expect(isZeroTransferFee(transferFee)).toBe(true)
        expect(
            calculateTransferFeeExcludedAmount(transferFee, amount).amount
        ).toBe(amount)
        expect(
            calculateTransferFeeIncludedAmount(transferFee, amount).amount
        ).toBe(amount)
    })

    test('leaves the amount unchanged when there is no fee', () => {
        const amount = 123n
        expect(calculateTransferFeeExcludedAmount(null, amount).amount).toBe(
            amount
        )
        expect(calculateTransferFeeIncludedAmount(null, amount).amount).toBe(
            amount
        )
    })
})

describe('compounding migration deposit', () => {
    const sqrtPrice = 583337266871351588n
    const quoteAmount = 50000000000n

    test('uses constant product for a compounding migration base', () => {
        const base = getMigrationBaseToken(
            quoteAmount,
            sqrtPrice,
            MigrationOption.MET_DAMM_V2,
            MigratedCollectFeeMode.Compounding
        )
        expect(base).toBe(constantProductBaseFromQuote(quoteAmount, sqrtPrice))
    })

    test('accepts a deposit whose price stays within 1% after the base fee', () => {
        const migrationSqrtPrice = getMigrationThresholdPrice(
            baseCurve.migrationQuoteThreshold,
            baseCurve.sqrtStartPrice,
            baseCurve.curve
        )
        expect(() =>
            validateCompoundingMigrationDeposit({
                migrationQuoteThreshold: baseCurve.migrationQuoteThreshold,
                migrationFeePercentage: baseCurve.migrationFee.feePercentage,
                migrationSqrtPrice,
                baseTransferFee: {
                    transferFeeBasisPoints: 250,
                    maximumFee: U64_MAX,
                },
            })
        ).not.toThrow()
    })

    test('rounds the scaled base up so the deposit price stays at or below the budget', () => {
        const [depositBase, depositQuote] = getMigrationDepositAmounts(
            10n,
            3n,
            10n,
            1n
        )
        expect(depositBase).toBe(4n)
        expect(depositQuote).toBe(1n)
    })

    test('rejects a compounding deposit below dead liquidity', () => {
        expect(() =>
            validateCompoundingMigrationDeposit({
                migrationQuoteThreshold: 1n,
                migrationFeePercentage: 0,
                migrationSqrtPrice: sqrtPrice,
            })
        ).toThrow()
    })
})

describe('transfer fee migration position split', () => {
    test('uses the configured percentage instead of the rounded bucket total', () => {
        const split = getTransferFeeMigrationPositionSplit({
            distributableLiquidity: 199n,
            partnerLiquidityPercentage: 1,
            partnerPermanentLockedLiquidityPercentage: 1,
            partnerVestingPercentage: 1,
        })
        const roundedBucketTotal = ((199n * 1n) / 100n) * 3n

        expect(split.secondPosition).toBe('partner')
        expect(split.numerator).toBe(30_000_000n)
        expect(split.secondPositionLiquidity).toBe(5n)
        expect(roundedBucketTotal).toBe(3n)
    })

    test('splits the creator side when the partner holds more liquidity', () => {
        const split = getTransferFeeMigrationPositionSplit({
            distributableLiquidity: 199n,
            partnerLiquidityPercentage: 60,
            partnerPermanentLockedLiquidityPercentage: 0,
            partnerVestingPercentage: 0,
        })

        expect(split.secondPosition).toBe('creator')
        expect(split.numerator).toBe(400000000n)
        expect(split.secondPositionLiquidity).toBe(79n)
    })

    test('splits the partner side when the two sides are equal', () => {
        const split = getTransferFeeMigrationPositionSplit({
            distributableLiquidity: 100n,
            partnerLiquidityPercentage: 50,
            partnerPermanentLockedLiquidityPercentage: 0,
            partnerVestingPercentage: 0,
        })

        expect(split.secondPosition).toBe('partner')
        expect(split.secondPositionLiquidity).toBe(50n)
    })
})

describe('transfer fee quotes', () => {
    const svm = initializeSVM()
    const rpc = createSvmRpc(svm)
    const client = new DynamicBondingCurveClient(rpc)
    const amountIn = 1_000_000_000n

    test('charges the Token-2022 quote mint fee before the config exists', async () => {
        const payer = await createAndFundWallet(svm)
        const quoteMint = await createTransferFeeQuoteMint(svm, payer, 100)
        const transferFees = await getSwapQuoteTransferFees(rpc, {
            quoteMint,
            quoteTokenFlag: TokenType.Token2022,
        })

        const quote = client.pool.getQuoteFromInputAmount({
            config: baseCurve,
            swapBaseForQuote: false,
            amountIn,
            quoteTokenFlag: TokenType.Token2022,
            ...transferFees,
        })

        const { amount: amountAfterFee } = calculateTransferFeeExcludedAmount(
            { transferFeeBasisPoints: 100, maximumFee: U64_MAX },
            amountIn
        )
        expect(quote.includedTransferFeeAmountIn).toBe(amountIn)
        expect(quote.includedFeeInputAmount).toBe(amountAfterFee)
    })

    test('rejects a mint address where a decoded Mint is expected', async () => {
        const address = (await generateKeyPairSigner())
            .address as unknown as Account<Mint>

        expect(() =>
            client.pool.getQuoteFromInputAmount({
                config: baseCurve,
                swapBaseForQuote: false,
                amountIn,
                quoteTokenFlag: TokenType.Token2022,
                quoteMint: address,
                currentEpoch: 0n,
            })
        ).toThrow('quoteMint must be the decoded Mint account')
        expect(() =>
            client.pool.getQuoteFromOutputAmount({
                config: baseCurve,
                swapBaseForQuote: false,
                amountOut: amountIn,
                baseMint: address,
                currentEpoch: 0n,
            })
        ).toThrow('baseMint must be the decoded Mint account')
    })

    test('a base transfer fee reduces the quote bought with quote tokens', () => {
        const noFee = client.pool.getQuoteFromInputAmount({
            config: baseCurve,
            swapBaseForQuote: false,
            amountIn,
        })
        const withFee = client.pool.getQuoteFromInputAmount({
            config: baseCurve,
            swapBaseForQuote: false,
            amountIn,
            baseTransferFeeBasisPoints: 250,
        })

        expect(withFee.includedFeeInputAmount).toBe(amountIn)
        expect(withFee.includedTransferFeeAmountIn).toBe(amountIn)
        expect(
            withFee.excludedTransferFeeAmountOut < withFee.outputAmount
        ).toBe(true)
        expect(withFee.excludedTransferFeeAmountOut < noFee.outputAmount).toBe(
            true
        )
        expect(withFee.minimumAmountOut).toBe(
            withFee.excludedTransferFeeAmountOut
        )
    })

    test('exact out round trips through the base transfer fee', () => {
        const exactIn = client.pool.getQuoteFromInputAmount({
            config: baseCurve,
            swapBaseForQuote: false,
            amountIn,
            baseTransferFeeBasisPoints: 250,
        })
        const exactOut = client.pool.getQuoteFromOutputAmount({
            config: baseCurve,
            swapBaseForQuote: false,
            amountOut: exactIn.excludedTransferFeeAmountOut,
            baseTransferFeeBasisPoints: 250,
        })
        const roundTrip = client.pool.getQuoteFromInputAmount({
            config: baseCurve,
            swapBaseForQuote: false,
            amountIn: exactOut.includedTransferFeeAmountIn,
            baseTransferFeeBasisPoints: 250,
        })

        expect(exactOut.excludedTransferFeeAmountOut).toBe(
            exactIn.excludedTransferFeeAmountOut
        )
        expect(
            roundTrip.excludedTransferFeeAmountOut >=
                exactIn.excludedTransferFeeAmountOut
        ).toBe(true)
    })

    async function decodedTransferFeeMint(
        transferFeeBasisPoints: number
    ): Promise<Account<Mint>> {
        const payer = await createAndFundWallet(svm)
        const address = await createTransferFeeQuoteMint(
            svm,
            payer,
            transferFeeBasisPoints,
            null
        )
        return fetchMint(rpc, address)
    }

    const baseFee250 = { transferFeeBasisPoints: 250, maximumFee: U64_MAX }

    /** The pool right after a no-fee buy of amountIn, so there is quote to sell back into. */
    function poolAfterBuy(): QuoteVirtualPool {
        const buy = client.pool.getQuoteFromInputAmount({
            config: baseCurve,
            swapBaseForQuote: false,
            amountIn,
        })
        return {
            poolState: {
                sqrtPrice: buy.nextSqrtPrice,
                quoteReserve: amountIn,
                activationPoint: 0n,
                hasSwap: 1,
                volatilityTracker: { volatilityAccumulator: 0n },
            },
        }
    }

    const quoteConfig: QuotePoolConfig = {
        poolFees: {
            baseFee: baseCurve.poolFees.baseFee,
            dynamicFee: { initialized: 0, binStep: 0, variableFeeControl: 0 },
        },
        collectFeeMode: baseCurve.collectFeeMode,
        sqrtStartPrice: baseCurve.sqrtStartPrice,
        migrationQuoteThreshold: baseCurve.migrationQuoteThreshold,
        migrationSqrtPrice: getMigrationThresholdPrice(
            baseCurve.migrationQuoteThreshold,
            baseCurve.sqrtStartPrice,
            baseCurve.curve
        ),
        curve: baseCurve.curve,
        enableFirstSwapWithMinFee: 0,
        quoteTokenFlag: TokenType.SPLToken,
        transferFeeFlag: 0,
        transferFeeBasisPoints: 0,
    }

    test('a sell with a base transfer fee swaps only what the pool receives after the fee', () => {
        const sellAmount = 10_000_000n
        const sell = (transferFees?: { baseTransferFeeBasisPoints: number }) =>
            swapQuoteExactIn(
                poolAfterBuy(),
                quoteConfig,
                true,
                sellAmount,
                0,
                false,
                0n,
                false,
                transferFees
            )
        const withFee = sell({ baseTransferFeeBasisPoints: 250 })
        const { amount: receivedByPool } = calculateTransferFeeExcludedAmount(
            baseFee250,
            sellAmount
        )
        const noFeeOnReceived = swapQuoteExactIn(
            poolAfterBuy(),
            quoteConfig,
            true,
            receivedByPool,
            0,
            false,
            0n,
            false
        )

        expect(withFee.includedTransferFeeAmountIn).toBe(sellAmount)
        expect(withFee.includedFeeInputAmount).toBe(receivedByPool)
        expect(withFee.outputAmount).toBe(noFeeOnReceived.outputAmount)
        expect(withFee.outputAmount < sell().outputAmount).toBe(true)
        expect(withFee.excludedTransferFeeAmountOut).toBe(withFee.outputAmount)
    })

    test('a partial-fill buy keeps the quote input and nets the base fee from the output', () => {
        const hugeAmountIn = 1_000_000_000_000_000n
        const partial = client.pool.getQuoteFromInputAmount({
            config: baseCurve,
            swapBaseForQuote: false,
            swapMode: SwapMode.PartialFill,
            amountIn: hugeAmountIn,
            baseTransferFeeBasisPoints: 250,
        })
        const { amount: netOutput } = calculateTransferFeeExcludedAmount(
            baseFee250,
            partial.outputAmount
        )

        expect(partial.includedTransferFeeAmountIn < hugeAmountIn).toBe(true)
        expect(
            partial.excludedTransferFeeAmountOut < partial.outputAmount
        ).toBe(true)
        expect(partial.excludedTransferFeeAmountOut).toBe(netOutput)
        expect(partial.minimumAmountOut).toBe(netOutput)
    })

    test('a decoded baseMint takes precedence over baseTransferFeeBasisPoints', async () => {
        const baseMint = await decodedTransferFeeMint(300)
        const quote = (transferFees: {
            baseMint?: Account<Mint>
            baseTransferFeeBasisPoints?: number
            currentEpoch?: bigint
        }) =>
            client.pool.getQuoteFromInputAmount({
                config: baseCurve,
                swapBaseForQuote: false,
                amountIn,
                ...transferFees,
            })

        const both = quote({
            baseMint,
            currentEpoch: 0n,
            baseTransferFeeBasisPoints: 100,
        })
        const mintOnly = quote({ baseMint, currentEpoch: 0n })
        const basisPointsOnly = quote({ baseTransferFeeBasisPoints: 100 })

        expect(both.excludedTransferFeeAmountOut).toBe(
            mintOnly.excludedTransferFeeAmountOut
        )
        expect(both.excludedTransferFeeAmountOut).toBe(
            calculateTransferFeeExcludedAmount(
                { transferFeeBasisPoints: 300, maximumFee: U64_MAX },
                both.outputAmount
            ).amount
        )
        expect(
            both.excludedTransferFeeAmountOut <
                basisPointsOnly.excludedTransferFeeAmountOut
        ).toBe(true)
    })

    test('a decoded zero-fee baseMint overrides a non-zero baseTransferFeeBasisPoints', async () => {
        const baseMint = await decodedTransferFeeMint(0)
        const quote = client.pool.getQuoteFromInputAmount({
            config: baseCurve,
            swapBaseForQuote: false,
            amountIn,
            baseMint,
            currentEpoch: 0n,
            baseTransferFeeBasisPoints: 250,
        })

        expect(quote.excludedTransferFeeAmountOut).toBe(quote.outputAmount)
    })

    test('a decoded baseMint or quoteMint needs currentEpoch', async () => {
        const mint = await decodedTransferFeeMint(100)
        const config = {
            quoteMint: mint.address,
            quoteTokenFlag: TokenType.Token2022,
            transferFeeBasisPoints: 0,
        } as unknown as PoolConfig

        expect(() =>
            client.pool.getQuoteFromInputAmount({
                config: baseCurve,
                swapBaseForQuote: false,
                amountIn,
                baseMint: mint,
            })
        ).toThrow('currentEpoch is required to quote a transfer fee')
        expect(() =>
            client.pool.getQuoteFromOutputAmount({
                config: baseCurve,
                swapBaseForQuote: false,
                amountOut: amountIn,
                quoteTokenFlag: TokenType.Token2022,
                quoteMint: mint,
            })
        ).toThrow('currentEpoch is required to quote a transfer fee')
        expect(() =>
            resolveSwapTransferFees(config, false, { quoteMint: mint })
        ).toThrow('currentEpoch is required to quote a transfer fee')
    })

    test('a Token-2022 quote mint requires quoteMint', async () => {
        const quoteMint = (await generateKeyPairSigner()).address
        const otherMint = (await generateKeyPairSigner()).address
        const config = {
            quoteMint,
            quoteTokenFlag: TokenType.Token2022,
            transferFeeBasisPoints: 0,
        } as unknown as PoolConfig

        expect(() => resolveSwapTransferFees(config, false)).toThrow(
            'quoteMint and currentEpoch are required for a Token-2022 quote mint'
        )
        expect(() =>
            resolveSwapTransferFees(config, false, {
                quoteMint: {
                    address: otherMint,
                } as Account<Mint>,
                currentEpoch: 0n,
            })
        ).toThrow('quoteMint does not match config.quoteMint')
        expect(
            resolveSwapTransferFees(
                { ...config, quoteTokenFlag: TokenType.SPLToken },
                false
            )
        ).toEqual({ input: null, output: null })
    })
})

describe('transfer fee config validation', () => {
    const transferFeeParameters = {
        transferFeeBasisPoints: 250,
        withheldAuthority: TransferFeeWithheldAuthority.Creator,
        migratedTransferFeeAuthorityOption:
            MigratedTransferFeeAuthorityOption.Partner,
    }

    test('accepts a token2022 base fee within the cap', () => {
        expect(() =>
            validateTransferFeeParameters(
                transferFeeParameters,
                TokenType.Token2022,
                feeClaimer
            )
        ).not.toThrow()
    })

    test('rejects a base fee above 10%', () => {
        expect(() =>
            validateTransferFeeParameters(
                {
                    ...transferFeeParameters,
                    transferFeeBasisPoints: MAX_BASE_TRANSFER_FEE_BPS + 1,
                },
                TokenType.Token2022,
                feeClaimer
            )
        ).toThrow('Invalid transfer fee parameters')
    })

    test('rejects a fractional base fee', () => {
        expect(() =>
            validateTransferFeeParameters(
                { ...transferFeeParameters, transferFeeBasisPoints: 250.5 },
                TokenType.Token2022,
                feeClaimer
            )
        ).toThrow('Invalid transfer fee parameters')
    })

    test('rejects a base fee on an SPL mint', () => {
        expect(() =>
            validateTransferFeeParameters(
                transferFeeParameters,
                TokenType.SPLToken,
                feeClaimer
            )
        ).toThrow('Base transfer fee requires token type Token2022')
    })

    test('rejects a zero fee that is immutable before and after migration', () => {
        expect(() =>
            validateTransferFeeParameters(
                {
                    transferFeeBasisPoints: 0,
                    withheldAuthority: TransferFeeWithheldAuthority.Creator,
                    migratedTransferFeeAuthorityOption:
                        MigratedTransferFeeAuthorityOption.Immutable,
                },
                TokenType.Token2022,
                feeClaimer
            )
        ).toThrow('Invalid transfer fee parameters')
        expect(() =>
            validateTransferFeeParameters(
                {
                    transferFeeBasisPoints: 0,
                    withheldAuthority: TransferFeeWithheldAuthority.Creator,
                    migratedTransferFeeAuthorityOption:
                        MigratedTransferFeeAuthorityOption.RevokeZeroFee,
                },
                TokenType.Token2022,
                feeClaimer
            )
        ).toThrow('Invalid transfer fee parameters')
    })

    test('accepts a zero fee when an authority remains after migration', () => {
        expect(() =>
            validateTransferFeeParameters(
                {
                    transferFeeBasisPoints: 0,
                    withheldAuthority: TransferFeeWithheldAuthority.Creator,
                    migratedTransferFeeAuthorityOption:
                        MigratedTransferFeeAuthorityOption.Creator,
                },
                TokenType.Token2022,
                feeClaimer
            )
        ).not.toThrow()
    })

    test('rejects a default fee claimer when the partner holds a transfer fee authority', () => {
        expect(() =>
            validateTransferFeeParameters(
                transferFeeParameters,
                TokenType.Token2022,
                DEFAULT_ADDRESS
            )
        ).toThrow('Invalid fee claimer')
    })

    describe('restrictions on the curve shape', () => {
        const compoundingMigratedPoolFee: MigratedPoolFeeConfig = {
            collectFeeMode: MigratedCollectFeeMode.Compounding,
            dynamicFee: 0,
            poolFeeBps: 100,
            compoundingFeeBps: 0,
        }
        const curveWith = (overrides: {
            lockedVesting?: LockedVestingParams
            migrationFeeOption?: MigrationFeeOption
            migratedPoolFee?: MigratedPoolFeeConfig
        }) => {
            const curve = buildCurve({
                ...curveBaseParams({
                    token: { tokenType: TokenType.Token2022 },
                    lockedVesting: overrides.lockedVesting,
                    migration: {
                        migrationOption: MigrationOption.MET_DAMM_V2,
                        migrationFeeOption:
                            overrides.migrationFeeOption ??
                            MigrationFeeOption.Customizable,
                        migrationFee: {
                            feePercentage: 0,
                            creatorFeePercentage: 0,
                        },
                        migratedPoolFee:
                            overrides.migratedPoolFee ??
                            compoundingMigratedPoolFee,
                    },
                }),
                percentageSupplyOnMigration: 20,
                migrationQuoteThreshold: 50,
            })
            const supply = curve.tokenSupply!.preMigrationTokenSupply
            return {
                ...curve,
                tokenSupply: {
                    preMigrationTokenSupply: supply,
                    postMigrationTokenSupply: supply,
                },
            }
        }

        const validate = (curve: ReturnType<typeof curveWith> | null) =>
            validateConfigParameters(
                {
                    ...(curve ?? baseCurve),
                    ...(curve ? {} : { tokenSupply: null }),
                    leftoverReceiver,
                },
                {
                    transferFeeParameters,
                    quoteMintHasTransferFee: false,
                    feeClaimer,
                }
            )

        test('accepts the compounding customizable curve with constant supply', () => {
            expect(() => validate(curveWith({}))).not.toThrow()
        })

        test('rejects a variable token supply', () => {
            expect(() => validate(null)).toThrow(
                'Transfer fee configs require a constant token supply'
            )
        })

        test('rejects locked vesting', () => {
            expect(() =>
                validate(
                    curveWith({
                        lockedVesting: {
                            totalLockedVestingAmount: 1_000_000,
                            numberOfVestingPeriod: 10,
                            cliffUnlockAmount: 0,
                            totalVestingDuration: 10,
                            cliffDurationFromMigrationTime: 0,
                        },
                    })
                )
            ).toThrow('Transfer fee configs cannot include locked vesting')
        })

        test('rejects a fixed migration fee option', () => {
            expect(() =>
                validate(
                    curveWith({
                        migrationFeeOption: MigrationFeeOption.FixedBps100,
                    })
                )
            ).toThrow(
                'Transfer fee configs require MigrationFeeOption.Customizable'
            )
        })

        test('rejects a migrated pool that does not compound', () => {
            expect(() =>
                validate(
                    curveWith({
                        migratedPoolFee: {
                            collectFeeMode: MigratedCollectFeeMode.QuoteToken,
                            dynamicFee: 0,
                            poolFeeBps: 100,
                        },
                    })
                )
            ).toThrow(
                'Transfer fee configs require MigratedCollectFeeMode.Compounding'
            )
        })
    })

    test('applies the transfer fee restrictions when the basis points are zero', () => {
        expect(() =>
            validateConfigParameters(
                {
                    ...baseCurve,
                    tokenSupply: null,
                    leftoverReceiver,
                },
                {
                    transferFeeParameters: {
                        transferFeeBasisPoints: 0,
                        withheldAuthority: TransferFeeWithheldAuthority.Creator,
                        migratedTransferFeeAuthorityOption:
                            MigratedTransferFeeAuthorityOption.Creator,
                    },
                    feeClaimer,
                }
            )
        ).toThrow('Transfer fee configs require a constant token supply')
    })

    test('rejects a default fee claimer for a Token-2022 partner authority', () => {
        expect(() =>
            validateConfigParameters(
                {
                    ...baseCurve,
                    tokenType: TokenType.Token2022,
                    tokenUpdateAuthority:
                        TokenAuthorityOption.PartnerUpdateAuthority,
                    leftoverReceiver,
                },
                { feeClaimer: DEFAULT_ADDRESS }
            )
        ).toThrow('Invalid fee claimer')
    })
})
