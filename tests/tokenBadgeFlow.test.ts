import {
    generateKeyPairSigner,
    type Address,
    type KeyPairSigner,
} from '@solana/kit'
import type { LiteSVM } from 'litesvm'
import { beforeEach, describe, expect, test } from 'vitest'
import {
    buildCurve,
    deriveDammV2PoolAddress,
    deriveDbcPoolAddress,
    deriveDbcPoolAuthority,
    deriveTokenBadgeAddress,
    DynamicBondingCurveClient,
    getCurrentPoint,
    getSwapQuoteTransferFees,
    MigrationFeeOption,
    MigrationOption,
    SwapMode,
    TokenAuthorityOption,
    TokenDecimal,
    TokenType,
    type SwapQuote2Params,
} from '../src'
import { fundSol } from './utils/common'
import { createSvmRpc } from './utils/rpc'
import { initializeSVM, sendTransaction } from './utils/svm'
import {
    createDammV2MigrationConfig,
    createDbcTokenBadge,
    createStockQuoteMint,
    getToken2022Balance,
    mintToken2022,
} from './utils/tokenBadgeFlow'
import { constantFee, curveBaseParams } from './utils/curve'

const TOKEN_NAME = 'TEST'
const TOKEN_SYMBOL = 'TEST'
const TOKEN_URI =
    'https://ipfs.io/ipfs/QmdcU6CRSNr6qYmyQAGjvFyZajEs9W1GH51rddCFw7S6p2'
const MIGRATION_QUOTE_THRESHOLD = 10
const QUOTE_DECIMALS = TokenDecimal.SIX

function buildBadgedQuoteCurveConfig() {
    return buildCurve({
        ...curveBaseParams({
            token: {
                tokenType: TokenType.Token2022,
                tokenQuoteDecimal: QUOTE_DECIMALS,
                tokenAuthorityOption:
                    TokenAuthorityOption.PartnerUpdateAuthority,
            },
            fee: { baseFeeParams: constantFee(25) },
            migration: {
                migrationOption: MigrationOption.MET_DAMM_V2,
                migrationFeeOption: MigrationFeeOption.FixedBps25,
                migrationFee: { feePercentage: 0, creatorFeePercentage: 0 },
            },
        }),
        percentageSupplyOnMigration: 20,
        migrationQuoteThreshold: MIGRATION_QUOTE_THRESHOLD,
    })
}

describe(
    'token badge quote mint full flow (DBC -> DAMM v2)',
    { timeout: 120000 },
    () => {
        let svm: LiteSVM
        let admin: KeyPairSigner
        let operator: KeyPairSigner
        let partner: KeyPairSigner
        let poolCreator: KeyPairSigner
        let user: KeyPairSigner
        let dbcClient: DynamicBondingCurveClient
        let quoteMint: Address
        let tokenBadge: Address

        beforeEach(async () => {
            svm = initializeSVM()
            admin = await generateKeyPairSigner()
            operator = await generateKeyPairSigner()
            partner = await generateKeyPairSigner()
            poolCreator = await generateKeyPairSigner()
            user = await generateKeyPairSigner()

            for (const account of [
                admin,
                operator,
                partner,
                poolCreator,
                user,
            ]) {
                fundSol(svm, account.address)
            }

            dbcClient = new DynamicBondingCurveClient(createSvmRpc(svm))
            quoteMint = await createStockQuoteMint(svm, admin)
            tokenBadge = await deriveTokenBadgeAddress(quoteMint)
        })

        test('rejects createConfig when the quote mint needs a badge and none is passed', async () => {
            const config = await generateKeyPairSigner()

            await expect(
                dbcClient.partner.createConfig({
                    config,
                    feeClaimer: partner.address,
                    leftoverReceiver: partner.address,
                    payer: partner,
                    quoteMint,
                    ...buildBadgedQuoteCurveConfig(),
                })
            ).rejects.toThrow(/requires an initialized token badge/)
        })

        test('badges a Token-2022 quote mint, launches on DBC, and migrates to DAMM v2', async () => {
            await createDbcTokenBadge(svm, admin, operator, quoteMint)

            const badgeAccount = await dbcClient.state.getTokenBadge(quoteMint)
            expect(badgeAccount).not.toBeNull()
            expect(badgeAccount!.tokenMint).toBe(quoteMint)

            const config = await generateKeyPairSigner()
            const curveConfig = buildBadgedQuoteCurveConfig()
            const { instructions: createConfigInstructions } =
                await dbcClient.partner.createConfig({
                    config,
                    feeClaimer: partner.address,
                    leftoverReceiver: partner.address,
                    payer: partner,
                    quoteMint,
                    tokenBadge,
                    ...curveConfig,
                })
            await sendTransaction(svm, createConfigInstructions, partner)

            const configState = await dbcClient.state.getPoolConfig(
                config.address
            )
            expect(configState).not.toBeNull()
            expect(configState!.quoteMint).toBe(quoteMint)
            expect(configState!.tokenType).toBe(TokenType.Token2022)

            const baseMint = await generateKeyPairSigner()
            const { instructions: createPoolInstructions } =
                await dbcClient.creator.createPool({
                    baseMint,
                    config: config.address,
                    name: TOKEN_NAME,
                    symbol: TOKEN_SYMBOL,
                    uri: TOKEN_URI,
                    payer: poolCreator,
                    poolCreator,
                    tokenBadge,
                })
            await sendTransaction(svm, createPoolInstructions, poolCreator)

            const pool = await deriveDbcPoolAddress(
                quoteMint,
                baseMint.address,
                config.address
            )
            const poolState = await dbcClient.state.getPool(pool)
            expect(poolState).not.toBeNull()
            expect(poolState!.poolState.isMigrated).toBe(0)

            const swapAmount = BigInt(
                (MIGRATION_QUOTE_THRESHOLD + 5) * 10 ** QUOTE_DECIMALS
            )
            await mintToken2022(svm, admin, quoteMint, user.address, swapAmount)

            const quoteParams: SwapQuote2Params = {
                virtualPool: poolState!,
                config: configState!,
                swapBaseForQuote: false,
                hasReferral: false,
                eligibleForFirstSwapWithMinFee: false,
                currentPoint: await getCurrentPoint(
                    createSvmRpc(svm),
                    configState!.activationType
                ),
                swapMode: SwapMode.PartialFill,
                amountIn: swapAmount,
            }
            expect(() => dbcClient.pool.swapQuote2(quoteParams)).toThrow(
                'quoteMint and currentEpoch are required for a Token-2022 quote mint'
            )
            const quoteTransferFees = await getSwapQuoteTransferFees(
                createSvmRpc(svm),
                configState!
            )
            expect(quoteTransferFees.quoteMint!.address).toBe(quoteMint)
            const quote = dbcClient.pool.swapQuote2({
                ...quoteParams,
                ...quoteTransferFees,
            })

            const { instructions: swapInstructions } =
                await dbcClient.pool.swap2({
                    pool,
                    owner: user,
                    payer: user,
                    swapBaseForQuote: false,
                    swapMode: SwapMode.PartialFill,
                    amountIn: swapAmount,
                    minimumAmountOut: 0n,
                    referralTokenAccount: null,
                })
            await sendTransaction(svm, swapInstructions, user)

            const userBaseAmount = await getToken2022Balance(
                svm,
                baseMint.address,
                user.address
            )
            expect(userBaseAmount).toBe(quote.excludedTransferFeeAmountOut)

            const poolAfterSwap = await dbcClient.state.getPool(pool)
            expect(
                poolAfterSwap!.poolState.quoteReserve >=
                    configState!.migrationQuoteThreshold
            ).toBe(true)
            expect(poolAfterSwap!.poolState.isMigrated).toBe(0)

            fundSol(svm, await deriveDbcPoolAuthority(), 1n)

            const dammConfig = await createDammV2MigrationConfig(svm, admin)

            const { instructions: migrateInstructions } =
                await dbcClient.migration.migrateToDammV2({
                    pool,
                    dammConfig,
                    payer: poolCreator,
                })
            await sendTransaction(svm, migrateInstructions, poolCreator)

            const poolAfterMigration = await dbcClient.state.getPool(pool)
            expect(poolAfterMigration!.poolState.isMigrated).toBe(1)

            const dammPool = await deriveDammV2PoolAddress(
                dammConfig,
                baseMint.address,
                quoteMint
            )
            expect(svm.getAccount(dammPool).exists).toBe(true)
        })
    }
)
