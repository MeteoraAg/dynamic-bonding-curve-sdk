import {
    generateKeyPairSigner,
    type Address,
    type KeyPairSigner,
} from '@solana/kit'
import type { LiteSVM } from 'litesvm'
import { beforeAll, describe, expect, test } from 'vitest'
import {
    ActivationType,
    calculateTransferFeeExcludedAmount,
    deriveDbcPoolAddress,
    DynamicBondingCurveClient,
    getCurrentPoint,
    getSwapQuoteTransferFees,
    SwapMode,
    U64_MAX,
    type PoolConfig,
    type VirtualPool,
} from '../src'
import { buildTransferFeeQuoteCurveConfig, fundSol } from './utils/common'
import { createSvmRpc } from './utils/rpc'
import { initializeSVM, sendTransaction } from './utils/svm'
import {
    createDbcTokenBadge,
    createTransferFeeQuoteMint,
    getToken2022Balance,
    mintToken2022,
} from './utils/tokenBadgeFlow'

const QUOTE_TRANSFER_FEE_BPS = 100
const SLIPPAGE_BPS = 50

describe(
    'swaps on a pool with a 100 bps transfer-fee quote mint',
    { timeout: 60000 },
    () => {
        let svm: LiteSVM
        let client: DynamicBondingCurveClient
        let user: KeyPairSigner
        let quoteMint: Address
        let baseMint: Address
        let configAddress: Address
        let pool: Address

        beforeAll(async () => {
            svm = initializeSVM()
            client = new DynamicBondingCurveClient(createSvmRpc(svm))
            user = await generateKeyPairSigner()
            const admin = await generateKeyPairSigner()
            const operator = await generateKeyPairSigner()
            const partner = await generateKeyPairSigner()
            const baseMintKeypair = await generateKeyPairSigner()
            const config = await generateKeyPairSigner()
            for (const account of [admin, operator, partner, user]) {
                fundSol(svm, account.address)
            }

            quoteMint = await createTransferFeeQuoteMint(
                svm,
                admin,
                QUOTE_TRANSFER_FEE_BPS
            )
            const tokenBadge = await createDbcTokenBadge(
                svm,
                admin,
                operator,
                quoteMint
            )
            await mintToken2022(
                svm,
                admin,
                quoteMint,
                user.address,
                100_000_000_000n
            )

            const { instructions } = await client.partner.createConfigAndPool({
                config,
                feeClaimer: partner.address,
                leftoverReceiver: partner.address,
                payer: partner,
                quoteMint,
                tokenBadge,
                ...buildTransferFeeQuoteCurveConfig(),
                preCreatePoolParam: {
                    baseMint: baseMintKeypair,
                    name: 'TEST',
                    symbol: 'TEST',
                    uri: 'https://ipfs.io/ipfs/QmdcU6CRSNr6qYmyQAGjvFyZajEs9W1GH51rddCFw7S6p2',
                    poolCreator: partner,
                },
            })
            await sendTransaction(svm, instructions, partner)

            baseMint = baseMintKeypair.address
            configAddress = config.address
            pool = await deriveDbcPoolAddress(
                quoteMint,
                baseMint,
                configAddress
            )
        })

        async function loadPoolState(): Promise<{
            virtualPool: VirtualPool
            poolConfig: PoolConfig
        }> {
            const virtualPool = await client.state.getPool(pool)
            const poolConfig = await client.state.getPoolConfig(configAddress)
            return { virtualPool: virtualPool!, poolConfig: poolConfig! }
        }

        async function quoteContext() {
            const { virtualPool, poolConfig } = await loadPoolState()
            return {
                virtualPool,
                config: poolConfig,
                slippageBps: SLIPPAGE_BPS,
                currentPoint: await getCurrentPoint(
                    createSvmRpc(svm),
                    ActivationType.Timestamp
                ),
                ...(await getSwapQuoteTransferFees(
                    createSvmRpc(svm),
                    poolConfig,
                    {
                        baseMint,
                    }
                )),
            }
        }

        async function balances() {
            return {
                quote: await getToken2022Balance(svm, quoteMint, user.address),
                base: await getToken2022Balance(svm, baseMint, user.address),
            }
        }

        const swapAccounts = () => ({
            owner: user,
            pool,
            referralTokenAccount: null,
            payer: user,
        })

        test('an ExactIn buy debits the quoted gross input and credits the quoted output', async () => {
            const amountIn = 1_000_000_000n
            const quote = client.pool.swapQuote2({
                ...(await quoteContext()),
                swapBaseForQuote: false,
                swapMode: SwapMode.ExactIn,
                amountIn,
            })
            const { amount: receivedByPool } =
                calculateTransferFeeExcludedAmount(
                    { transferFeeBasisPoints: 100, maximumFee: U64_MAX },
                    amountIn
                )
            expect(quote.includedTransferFeeAmountIn).toBe(amountIn)
            expect(quote.includedFeeInputAmount).toBe(receivedByPool)

            const before = await balances()
            const { instructions: swapInstructions } = await client.pool.swap2({
                ...swapAccounts(),
                swapBaseForQuote: false,
                swapMode: SwapMode.ExactIn,
                amountIn,
                minimumAmountOut: quote.minimumAmountOut,
            })
            await sendTransaction(svm, swapInstructions, user)
            const after = await balances()

            expect(before.quote - after.quote).toBe(
                quote.includedTransferFeeAmountIn
            )
            expect(after.base - before.base).toBe(
                quote.excludedTransferFeeAmountOut
            )
        })

        test('an ExactOut buy debits the quoted gross input and credits exactly the requested output', async () => {
            const amountOut = 1_000_000n
            const quote = client.pool.swapQuote2({
                ...(await quoteContext()),
                swapBaseForQuote: false,
                swapMode: SwapMode.ExactOut,
                amountOut,
            })
            expect(quote.excludedTransferFeeAmountOut).toBe(amountOut)

            const before = await balances()
            const { instructions: swapInstructions } = await client.pool.swap2({
                ...swapAccounts(),
                swapBaseForQuote: false,
                swapMode: SwapMode.ExactOut,
                amountOut,
                maximumAmountIn: quote.maximumAmountIn,
            })
            await sendTransaction(svm, swapInstructions, user)
            const after = await balances()

            expect(before.quote - after.quote).toBe(
                quote.includedTransferFeeAmountIn
            )
            expect(after.base - before.base).toBe(amountOut)
        })

        test('an ExactIn sell debits the base input and credits the output net of the quote transfer fee', async () => {
            // a sell needs base tokens and a price above the curve's start
            const { instructions: buyInstructions } = await client.pool.swap2({
                ...swapAccounts(),
                swapBaseForQuote: false,
                swapMode: SwapMode.ExactIn,
                amountIn: 1_000_000_000n,
                minimumAmountOut: 0n,
            })
            await sendTransaction(svm, buyInstructions, user)

            const amountIn = 500_000n
            const quote = client.pool.swapQuote2({
                ...(await quoteContext()),
                swapBaseForQuote: true,
                swapMode: SwapMode.ExactIn,
                amountIn,
            })
            expect(
                quote.excludedTransferFeeAmountOut < quote.outputAmount
            ).toBe(true)
            expect(
                calculateTransferFeeExcludedAmount(
                    { transferFeeBasisPoints: 100, maximumFee: U64_MAX },
                    quote.outputAmount
                ).amount
            ).toBe(quote.excludedTransferFeeAmountOut)

            const before = await balances()
            const { instructions: swapInstructions } = await client.pool.swap2({
                ...swapAccounts(),
                swapBaseForQuote: true,
                swapMode: SwapMode.ExactIn,
                amountIn,
                minimumAmountOut: quote.minimumAmountOut,
            })
            await sendTransaction(svm, swapInstructions, user)
            const after = await balances()

            expect(before.base - after.base).toBe(
                quote.includedTransferFeeAmountIn
            )
            expect(after.quote - before.quote).toBe(
                quote.excludedTransferFeeAmountOut
            )
        })
    }
)
