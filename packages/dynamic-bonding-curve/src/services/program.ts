import {
    createAddressWithSeed,
    fetchEncodedAccount,
    unwrapOption,
    type Account,
    type AccountMeta,
    type Address,
    type Instruction,
    type TransactionSigner,
} from '@solana/kit'
import {
    getAllocateWithSeedInstruction,
    getTransferSolInstruction,
    SYSTEM_PROGRAM_ADDRESS,
} from '@solana-program/system'
import {
    decodeMint,
    fetchMaybeMint,
    getCloseAccountInstruction,
    getInitializeAccount3Instruction,
    getTokenSize,
    resolveExtraAccountMetasForExecute,
    TOKEN_2022_PROGRAM_ADDRESS,
    TOKEN_PROGRAM_ADDRESS,
    type Mint,
} from '@solana-program/token-2022'
import {
    deriveDbcEventAuthority,
    deriveDbcPoolAddress,
    deriveDbcPoolAuthority,
    deriveDbcTokenVaultAddress,
    deriveMintMetadata,
    getOrCreateATAs,
    getTokenProgram,
    getTokenBadgeRemainingAccounts,
    deriveTokenBadgeAddress,
    hasTransferFeeOrConfigAuthority,
    isSupportedQuoteMint,
    unwrapSOLInstruction,
    isNativeSol,
    validateConfigParameters,
    validateTransferHookProgramExecutable,
    withRemainingAccounts,
    type DbcRpc,
} from '../helpers'
import {
    AccountsType,
    getCreateConfig2Instruction,
    getCreateConfigInstruction,
    getCreateConfigWithTransferHookInstruction,
    getInitializeVirtualPoolWithSplTokenInstruction,
    getInitializeVirtualPoolWithToken2022Instruction,
    getInitializeVirtualPoolWithToken2022TransferHookInstruction,
    getSwap2WithTransferHookInstruction,
    getSwapInstruction,
    getWithdrawMigrationFeeInstruction,
} from '../generated/dynamic-bonding-curve'
import {
    ConfigParameters,
    CreatePoolParams,
    FirstBuyParams,
    FirstBuyWithTransferHookParams,
    PoolConfig,
    PrepareSwapParams,
    SwapMode,
    TokenType,
    TransferFeeParameters,
    TransferHookAccountsInfo,
    VirtualPool,
} from '../types'
import {
    DEFAULT_ADDRESS,
    DYNAMIC_BONDING_CURVE_PROGRAM_ID,
    METAPLEX_PROGRAM_ID,
    NATIVE_MINT,
} from '../constants'
import { getEpochTransferFee } from '../math/transferFee'
import type { DbcClientContext } from '../client'
import { StateService } from './state'
import { prepareSwapAccounts } from '../helpers/swap'

const WITHDRAW_MIGRATION_FEE_FLAG = { partner: 0, creator: 1 } as const

// seed of the claimer-derived wrapped SOL account a native SOL fee claim
// opens and closes in the same transaction
const CLAIM_WSOL_SEED = 'dbc-claim-wsol'

type ProgramAccounts = {
    poolAuthority: Address
    eventAuthority: Address
    program: Address
}

type ClaimTradingFeeAccounts = ProgramAccounts & {
    pool: Address
    tokenAAccount: Address
    tokenBAccount: Address
    baseVault: Address
    quoteVault: Address
    baseMint: Address
    quoteMint: Address
    tokenBaseProgram: Address
    tokenQuoteProgram: Address
}

type QuoteMint = {
    mint: Account<Mint>
    tokenProgram: Address
    currentEpoch: bigint
    /** The token badge the program's instructions need, if the mint has one. */
    tokenBadge?: Address
}

type CreateConfigBuildParams = {
    configParam: ConfigParameters
    config: TransactionSigner
    feeClaimer: Address
    leftoverReceiver: Address
    payer: TransactionSigner
    quoteMint: Address
    tokenBadge?: Address
}

/** A config's instructions and the quote mint it resolved, for the pool instructions that follow. */
type CreateConfigBuild = { instructions: Instruction[]; quote: QuoteMint }

export type TransferHookTransfer = {
    accountsType: AccountsType
    source: Address
    destination: Address
    authority: Address
    /** The wallet whose associated token account is `destination`, when this transaction may create it. */
    recipient?: Address
}

export class DynamicBondingCurveProgram {
    protected rpc: DbcRpc
    protected state: StateService
    private derivedProgramAccounts?: Promise<ProgramAccounts>

    constructor(client: DbcClientContext) {
        this.state = client.state
        this.rpc = client.rpc
    }

    /** The accounts every instruction takes that depend only on the program, derived once. */
    protected programAccounts(): Promise<ProgramAccounts> {
        this.derivedProgramAccounts ??= Promise.all([
            deriveDbcPoolAuthority(),
            deriveDbcEventAuthority(),
        ]).then(([poolAuthority, eventAuthority]) => ({
            poolAuthority,
            eventAuthority,
            program: DYNAMIC_BONDING_CURVE_PROGRAM_ID,
        }))
        return this.derivedProgramAccounts
    }

    protected async getPoolWithConfig(pool: Address): Promise<{
        virtualPool: VirtualPool
        poolConfigState: PoolConfig
        isTransferHookPool: boolean
    }> {
        const found = await this.state.getPoolWithKind(pool)
        if (!found) {
            throw new Error(`Pool not found: ${pool}`)
        }
        const { virtualPool, isTransferHookPool } = found

        const poolConfigState = await this.state.getPoolConfig(
            virtualPool.poolState.config
        )
        if (!poolConfigState) {
            throw new Error(
                `Pool config not found: ${virtualPool.poolState.config}`
            )
        }

        return { virtualPool, poolConfigState, isTransferHookPool }
    }

    protected prepareSwapParams(
        swapBaseForQuote: boolean,
        virtualPoolState: { baseMint: Address },
        poolConfigState: {
            quoteMint: Address
            quoteTokenFlag: TokenType
            tokenType: TokenType
        }
    ): PrepareSwapParams {
        const base = {
            mint: virtualPoolState.baseMint,
            program: getTokenProgram(poolConfigState.tokenType),
        }
        const quote = {
            mint: poolConfigState.quoteMint,
            program: getTokenProgram(poolConfigState.quoteTokenFlag),
        }
        const [input, output] = swapBaseForQuote ? [base, quote] : [quote, base]
        return {
            inputMint: input.mint,
            outputMint: output.mint,
            inputTokenProgram: input.program,
            outputTokenProgram: output.program,
        }
    }

    private async getQuoteMintState(quoteMint: Address): Promise<{
        mint: Account<Mint>
        tokenProgram: Address
        currentEpoch: bigint
    }> {
        const [mint, { epoch }] = await Promise.all([
            fetchMaybeMint(this.rpc, quoteMint),
            this.rpc.getEpochInfo().send(),
        ])
        if (!mint.exists) {
            throw new Error(`Quote mint not found: ${quoteMint}`)
        }
        return {
            mint,
            tokenProgram: mint.programAddress,
            currentEpoch: epoch,
        }
    }

    /**
     * The token badge a config or pool instruction needs for its quote mint:
     * none for a permissionless mint, otherwise the mint's initialized badge.
     * Mirrors the program's get_mint_score.
     */
    private async resolveQuoteMintTokenBadge(
        quoteMint: Account<Mint>,
        currentEpoch: bigint,
        tokenBadge?: Address,
        allowQuoteTransferFee = true
    ): Promise<Address | undefined> {
        if (isSupportedQuoteMint(quoteMint, currentEpoch)) {
            return tokenBadge
        }

        if (
            !allowQuoteTransferFee &&
            hasTransferFeeOrConfigAuthority(quoteMint, currentEpoch)
        ) {
            throw new Error(
                `Quote mint ${quoteMint.address} has a non-zero transfer fee or a live transfer fee config authority`
            )
        }

        const expectedTokenBadge = await deriveTokenBadgeAddress(
            quoteMint.address
        )
        if (tokenBadge && tokenBadge !== expectedTokenBadge) {
            throw new Error(
                `Invalid token badge for quote mint ${quoteMint.address}`
            )
        }
        const tokenBadgeAccount = await fetchEncodedAccount(
            this.rpc,
            expectedTokenBadge
        )
        if (
            !tokenBadgeAccount.exists ||
            tokenBadgeAccount.programAddress !==
                DYNAMIC_BONDING_CURVE_PROGRAM_ID
        ) {
            throw new Error(
                `Quote mint ${quoteMint.address} requires an initialized token badge`
            )
        }
        return expectedTokenBadge
    }

    private async withTokenBadge(
        state: Omit<QuoteMint, 'tokenBadge'>,
        tokenBadge?: Address,
        allowQuoteTransferFee = true
    ): Promise<QuoteMint> {
        return {
            ...state,
            tokenBadge: await this.resolveQuoteMintTokenBadge(
                state.mint,
                state.currentEpoch,
                tokenBadge,
                allowQuoteTransferFee
            ),
        }
    }

    /** The quote mint's state and token badge, fetched once for a whole transaction build. */
    protected async resolveQuoteMint(
        quoteMint: Address,
        tokenBadge?: Address,
        allowQuoteTransferFee = true
    ): Promise<QuoteMint> {
        return this.withTokenBadge(
            await this.getQuoteMintState(quoteMint),
            tokenBadge,
            allowQuoteTransferFee
        )
    }

    protected async buildCreateConfig(
        params: CreateConfigBuildParams
    ): Promise<CreateConfigBuild> {
        const { configParam, config, feeClaimer, leftoverReceiver, payer } =
            params
        validateConfigParameters(
            { ...configParam, leftoverReceiver },
            { feeClaimer }
        )
        const state = await this.getQuoteMintState(params.quoteMint)
        if (hasTransferFeeOrConfigAuthority(state.mint, state.currentEpoch)) {
            throw new Error(
                'Quote mint has a non-zero transfer fee or a live transfer fee config authority, use createConfig2'
            )
        }
        const quote = await this.withTokenBadge(state, params.tokenBadge)

        const instruction = getCreateConfigInstruction({
            ...(await this.programAccounts()),
            config,
            feeClaimer,
            leftoverReceiver,
            quoteMint: quote.mint.address,
            payer,
            systemProgram: SYSTEM_PROGRAM_ADDRESS,
            configParameters: configParam,
        })
        return {
            instructions: [
                withRemainingAccounts(
                    instruction,
                    getTokenBadgeRemainingAccounts(quote.tokenBadge)
                ),
            ],
            quote,
        }
    }

    protected async buildCreateConfig2(
        params: CreateConfigBuildParams & {
            transferFeeParameters: TransferFeeParameters | null
        }
    ): Promise<CreateConfigBuild> {
        const {
            configParam,
            config,
            feeClaimer,
            leftoverReceiver,
            payer,
            transferFeeParameters,
        } = params
        const state = await this.getQuoteMintState(params.quoteMint)
        validateConfigParameters(
            { ...configParam, leftoverReceiver },
            {
                transferFeeParameters,
                quoteMintHasTransferFee: hasTransferFeeOrConfigAuthority(
                    state.mint,
                    state.currentEpoch
                ),
                quoteEpochTransferFee: getEpochTransferFee(
                    state.mint,
                    state.currentEpoch
                ),
                feeClaimer,
            }
        )
        const quote = await this.withTokenBadge(state, params.tokenBadge)

        const instruction = getCreateConfig2Instruction({
            ...(await this.programAccounts()),
            config,
            feeClaimer,
            leftoverReceiver,
            quoteMint: quote.mint.address,
            payer,
            systemProgram: SYSTEM_PROGRAM_ADDRESS,
            configParameters: configParam,
            transferFeeParameters,
        })
        return {
            instructions: [
                withRemainingAccounts(
                    instruction,
                    getTokenBadgeRemainingAccounts(quote.tokenBadge)
                ),
            ],
            quote,
        }
    }

    protected async buildCreateConfigWithTransferHook(
        params: CreateConfigBuildParams & { transferHookProgram: Address }
    ): Promise<CreateConfigBuild> {
        const {
            configParam,
            config,
            feeClaimer,
            leftoverReceiver,
            payer,
            transferHookProgram,
        } = params
        validateConfigParameters(
            { ...configParam, leftoverReceiver },
            { isTransferHook: true, transferHookProgram, feeClaimer }
        )
        const state = await this.getQuoteMintState(params.quoteMint)
        if (hasTransferFeeOrConfigAuthority(state.mint, state.currentEpoch)) {
            throw new Error(
                'Quote mint has a non-zero transfer fee or a live transfer fee config authority'
            )
        }
        if (
            !(await validateTransferHookProgramExecutable(
                this.rpc,
                transferHookProgram
            ))
        ) {
            throw new Error(
                `Transfer hook program ${transferHookProgram} is not an executable account`
            )
        }
        const quote = await this.withTokenBadge(state, params.tokenBadge)

        const instruction = getCreateConfigWithTransferHookInstruction({
            ...(await this.programAccounts()),
            config,
            feeClaimer,
            leftoverReceiver,
            quoteMint: quote.mint.address,
            transferHookProgram,
            payer,
            systemProgram: SYSTEM_PROGRAM_ADDRESS,
            configParameters: configParam,
        })
        return {
            instructions: [
                withRemainingAccounts(
                    instruction,
                    getTokenBadgeRemainingAccounts(quote.tokenBadge)
                ),
            ],
            quote,
        }
    }

    protected async buildCreatePool(
        createPoolParam: CreatePoolParams,
        tokenType: TokenType,
        quote: QuoteMint
    ): Promise<Instruction[]> {
        const { baseMint, name, symbol, uri, poolCreator, config, payer } =
            createPoolParam

        const quoteMint = quote.mint.address
        const [programAccounts, pool] = await Promise.all([
            this.programAccounts(),
            deriveDbcPoolAddress(quoteMint, baseMint.address, config),
        ])
        const [baseVault, quoteVault] = await Promise.all([
            deriveDbcTokenVaultAddress(pool, baseMint.address),
            deriveDbcTokenVaultAddress(pool, quoteMint),
        ])
        const accounts = {
            ...programAccounts,
            pool,
            config,
            payer,
            creator: poolCreator,
            baseMint,
            baseVault,
            quoteVault,
            quoteMint,
            tokenQuoteProgram: quote.tokenProgram,
            systemProgram: SYSTEM_PROGRAM_ADDRESS,
        }
        const badgeAccounts = getTokenBadgeRemainingAccounts(quote.tokenBadge)

        if (tokenType === TokenType.SPLToken) {
            return [
                withRemainingAccounts(
                    getInitializeVirtualPoolWithSplTokenInstruction({
                        ...accounts,
                        mintMetadata: await deriveMintMetadata(
                            baseMint.address
                        ),
                        metadataProgram: METAPLEX_PROGRAM_ID,
                        tokenProgram: TOKEN_PROGRAM_ADDRESS,
                        params: { name, symbol, uri },
                    }),
                    badgeAccounts
                ),
            ]
        }
        return [
            withRemainingAccounts(
                getInitializeVirtualPoolWithToken2022Instruction({
                    ...accounts,
                    tokenProgram: TOKEN_2022_PROGRAM_ADDRESS,
                    params: { name, symbol, uri },
                }),
                badgeAccounts
            ),
        ]
    }

    protected async buildCreatePoolWithTransferHook(
        createPoolParam: CreatePoolParams,
        transferHookProgram: Address,
        quote: QuoteMint
    ): Promise<Instruction[]> {
        const { baseMint, name, symbol, uri, poolCreator, config, payer } =
            createPoolParam

        const quoteMint = quote.mint.address
        const [programAccounts, pool] = await Promise.all([
            this.programAccounts(),
            deriveDbcPoolAddress(quoteMint, baseMint.address, config),
        ])
        const [baseVault, quoteVault] = await Promise.all([
            deriveDbcTokenVaultAddress(pool, baseMint.address),
            deriveDbcTokenVaultAddress(pool, quoteMint),
        ])

        return [
            withRemainingAccounts(
                getInitializeVirtualPoolWithToken2022TransferHookInstruction({
                    ...programAccounts,
                    pool,
                    config,
                    payer,
                    creator: poolCreator,
                    baseMint,
                    baseVault,
                    quoteVault,
                    quoteMint,
                    transferHookProgram,
                    tokenQuoteProgram: quote.tokenProgram,
                    tokenProgram: TOKEN_2022_PROGRAM_ADDRESS,
                    systemProgram: SYSTEM_PROGRAM_ADDRESS,
                    params: { name, symbol, uri },
                }),
                getTokenBadgeRemainingAccounts(quote.tokenBadge)
            ),
        ]
    }

    /** Accounts and SOL handling shared by the first-buy swap builders. */
    private async prepareFirstBuy(
        firstBuyParam: FirstBuyParams,
        baseMint: Address,
        config: Address,
        tokenType: TokenType,
        quote: QuoteMint,
        enableFirstSwapWithMinFee: boolean
    ) {
        const { buyer, receiver, buyAmount } = firstBuyParam

        const quoteMint = quote.mint.address
        const inputTokenProgram = quote.tokenProgram
        const outputTokenProgram = getTokenProgram(tokenType)
        const [programAccounts, pool] = await Promise.all([
            this.programAccounts(),
            deriveDbcPoolAddress(quoteMint, baseMint, config),
        ])
        const [baseVault, quoteVault, swapAccounts] = await Promise.all([
            deriveDbcTokenVaultAddress(pool, baseMint),
            deriveDbcTokenVaultAddress(pool, quoteMint),
            prepareSwapAccounts({
                rpc: this.rpc,
                payer: buyer,
                inputOwner: buyer,
                outputOwner: receiver ?? buyer.address,
                unwrapAuthority: buyer,
                inputMint: quoteMint,
                outputMint: baseMint,
                inputTokenProgram,
                outputTokenProgram,
                wrapAmount: buyAmount,
                // a pool created in this transaction has no rate limiter window to check
                includeInstructionSysvar: enableFirstSwapWithMinFee,
            }),
        ])

        return {
            ...swapAccounts,
            accounts: {
                ...programAccounts,
                baseMint,
                quoteMint,
                pool,
                baseVault,
                quoteVault,
                config,
                referralTokenAccount:
                    firstBuyParam.referralTokenAccount ?? undefined,
                inputTokenAccount: swapAccounts.inputTokenAccount,
                outputTokenAccount: swapAccounts.outputTokenAccount,
                payer: buyer,
                tokenBaseProgram: outputTokenProgram,
                tokenQuoteProgram: inputTokenProgram,
            },
        }
    }

    protected async buildSwapBuy(
        firstBuyParam: FirstBuyParams,
        baseMint: Address,
        config: Address,
        tokenType: TokenType,
        quote: QuoteMint,
        enableFirstSwapWithMinFee: boolean
    ): Promise<Instruction[]> {
        const {
            accounts,
            preInstructions,
            postInstructions,
            remainingAccounts,
        } = await this.prepareFirstBuy(
            firstBuyParam,
            baseMint,
            config,
            tokenType,
            quote,
            enableFirstSwapWithMinFee
        )

        return [
            ...preInstructions,
            withRemainingAccounts(
                getSwapInstruction({
                    ...accounts,
                    params: {
                        amountIn: firstBuyParam.buyAmount,
                        minimumAmountOut: firstBuyParam.minimumAmountOut,
                    },
                }),
                remainingAccounts
            ),
            ...postInstructions,
        ]
    }

    protected async buildSwap2WithTransferHookBuy(
        firstBuyParam: FirstBuyWithTransferHookParams,
        baseMint: Address,
        config: Address,
        quote: QuoteMint,
        enableFirstSwapWithMinFee: boolean
    ): Promise<Instruction[]> {
        const { transferHookAccountsInfo, transferHookAccounts } = firstBuyParam
        // the base mint does not exist before the pool is created, so its hook
        // accounts cannot be resolved here
        if (!transferHookAccountsInfo || !transferHookAccounts?.length) {
            throw new Error(
                'transferHookAccountsInfo and transferHookAccounts are required for a first buy bundled with pool creation'
            )
        }

        const {
            accounts,
            preInstructions,
            postInstructions,
            remainingAccounts,
        } = await this.prepareFirstBuy(
            firstBuyParam,
            baseMint,
            config,
            TokenType.Token2022,
            quote,
            enableFirstSwapWithMinFee
        )
        remainingAccounts.push(...transferHookAccounts)

        return [
            ...preInstructions,
            withRemainingAccounts(
                getSwap2WithTransferHookInstruction({
                    ...accounts,
                    params: {
                        amount0: firstBuyParam.buyAmount,
                        amount1: firstBuyParam.minimumAmountOut,
                        swapMode: SwapMode.ExactIn,
                    },
                    transferHookAccountsInfo,
                }),
                remainingAccounts
            ),
            ...postInstructions,
        ]
    }

    /**
     * The shared steps of a trading fee claim. A native SOL fee goes through
     * a wrapped SOL account derived from the claimer that is closed to
     * feeReceiver in the same transaction, so the fee arrives as SOL and the
     * claimer's own wrapped SOL account is never touched. `hook` is set for
     * the transfer-hook claim variant.
     */
    protected async prepareTradingFeeClaim(params: {
        payer: TransactionSigner
        feeReceiver: Address
        claimer: TransactionSigner
        pool: Address
        transferHook: boolean
        /** The method that claims from a transfer-hook pool, named in the error. */
        transferHookMethod: string
    }): Promise<{
        accounts: ClaimTradingFeeAccounts
        config: Address
        preInstructions: Instruction[]
        postInstructions: Instruction[]
        hook?: { info: TransferHookAccountsInfo; accounts: AccountMeta[] }
    }> {
        const { payer, feeReceiver, claimer, pool, transferHook } = params
        const { virtualPool, poolConfigState, isTransferHookPool } =
            await this.getPoolWithConfig(pool)
        if (isTransferHookPool && !transferHook) {
            throw new Error(
                `Pool uses a transfer hook, use ${params.transferHookMethod}`
            )
        }

        const { poolState } = virtualPool
        const { quoteMint, tokenType, quoteTokenFlag } = poolConfigState
        const tokenBaseProgram = getTokenProgram(tokenType)
        const tokenQuoteProgram = getTokenProgram(quoteTokenFlag)
        const quoteIsSol = isNativeSol(quoteMint)

        const {
            addresses: [tokenAAccount, quoteAta],
            instructions: preInstructions,
        } = await getOrCreateATAs(this.rpc, payer, [
            {
                mint: poolState.baseMint,
                owner: feeReceiver,
                tokenProgram: tokenBaseProgram,
            },
            ...(quoteIsSol
                ? []
                : [
                      {
                          mint: quoteMint,
                          owner: feeReceiver,
                          tokenProgram: tokenQuoteProgram,
                      },
                  ]),
        ])
        const tokenBAccount = quoteIsSol
            ? await createAddressWithSeed({
                  baseAddress: claimer.address,
                  seed: CLAIM_WSOL_SEED,
                  programAddress: tokenQuoteProgram,
              })
            : quoteAta
        const postInstructions: Instruction[] = []
        if (quoteIsSol) {
            const accountSize = getTokenSize()
            // createAccountWithSeed fails once anyone sends lamports to this
            // address, so fund and allocate it separately
            preInstructions.push(
                getTransferSolInstruction({
                    source: payer,
                    destination: tokenBAccount,
                    amount: await this.rpc
                        .getMinimumBalanceForRentExemption(BigInt(accountSize))
                        .send(),
                }),
                getAllocateWithSeedInstruction({
                    newAccount: tokenBAccount,
                    baseAccount: claimer,
                    base: claimer.address,
                    seed: CLAIM_WSOL_SEED,
                    space: accountSize,
                    programAddress: tokenQuoteProgram,
                }),
                getInitializeAccount3Instruction(
                    {
                        account: tokenBAccount,
                        mint: NATIVE_MINT,
                        owner: claimer.address,
                    },
                    { programAddress: tokenQuoteProgram }
                )
            )
            postInstructions.push(
                getCloseAccountInstruction(
                    {
                        account: tokenBAccount,
                        destination: feeReceiver,
                        owner: claimer,
                    },
                    { programAddress: tokenQuoteProgram }
                )
            )
        }
        const programAccounts = await this.programAccounts()
        const accounts = {
            ...programAccounts,
            pool,
            tokenAAccount,
            tokenBAccount,
            baseVault: poolState.baseVault,
            quoteVault: poolState.quoteVault,
            baseMint: poolState.baseMint,
            quoteMint,
            tokenBaseProgram,
            tokenQuoteProgram,
        }

        return {
            accounts,
            config: poolState.config,
            preInstructions,
            postInstructions,
            hook: transferHook
                ? await this.getRemainingAccountsForTransferHook(
                      poolState.baseMint,
                      [
                          {
                              accountsType: AccountsType.TransferHookBase,
                              source: poolState.baseVault,
                              destination: tokenAAccount,
                              authority: programAccounts.poolAuthority,
                              recipient: feeReceiver,
                          },
                      ]
                  )
                : undefined,
        }
    }

    /** The extra accounts a Token-2022 transfer hook needs for each transfer, in the program's slice format. */
    protected async getRemainingAccountsForTransferHook(
        mint: Address,
        transfers: TransferHookTransfer[]
    ): Promise<{
        info: TransferHookAccountsInfo
        accounts: AccountMeta[]
    }> {
        const mintInfo = await fetchEncodedAccount(this.rpc, mint)
        if (!mintInfo.exists) {
            throw new Error(`Invalid mint: ${mint}`)
        }
        if (mintInfo.programAddress === TOKEN_PROGRAM_ADDRESS) {
            return { info: { slices: [] }, accounts: [] }
        }

        const transferHook = unwrapOption(
            decodeMint(mintInfo).data.extensions
        )?.find((extension) => extension.__kind === 'TransferHook')
        if (!transferHook || transferHook.programId === DEFAULT_ADDRESS) {
            return { info: { slices: [] }, accounts: [] }
        }

        const slices: TransferHookAccountsInfo['slices'] = []
        const accounts: AccountMeta[] = []
        for (const transfer of transfers) {
            const transferHookAccounts =
                await resolveExtraAccountMetasForExecute({
                    rpc: this.rpc,
                    transferHookProgramAddress: transferHook.programId,
                    source: transfer.source,
                    mint,
                    destination: transfer.destination,
                    owner: transfer.authority,
                    recipient: transfer.recipient,
                    amount: 0n,
                })
            slices.push({
                accountsType: transfer.accountsType,
                length: transferHookAccounts.length,
            })
            accounts.push(...transferHookAccounts)
        }

        return { info: { slices }, accounts }
    }

    protected async buildWithdrawMigrationFee(
        role: keyof typeof WITHDRAW_MIGRATION_FEE_FLAG,
        pool: Address,
        sender: TransactionSigner
    ): Promise<Instruction[]> {
        const { accounts, preInstructions, postInstructions } =
            await this.resolveWithdrawAccounts(pool, sender)

        return [
            ...preInstructions,
            getWithdrawMigrationFeeInstruction({
                ...accounts,
                sender,
                flag: WITHDRAW_MIGRATION_FEE_FLAG[role],
            }),
            ...postInstructions,
        ]
    }

    /**
     * The accounts a quote withdrawal from the pool shares across the
     * partner and creator surplus and migration fee instructions, with the
     * signer's quote token account created and SOL unwrapped afterwards.
     */
    protected async resolveWithdrawAccounts(
        pool: Address,
        owner: TransactionSigner
    ): Promise<{
        accounts: ProgramAccounts & {
            config: Address
            virtualPool: Address
            tokenQuoteAccount: Address
            quoteVault: Address
            quoteMint: Address
            tokenQuoteProgram: Address
        }
        preInstructions: Instruction[]
        postInstructions: Instruction[]
    }> {
        const { virtualPool, poolConfigState } =
            await this.getPoolWithConfig(pool)
        const tokenQuoteProgram = getTokenProgram(
            poolConfigState.quoteTokenFlag
        )
        const {
            addresses: [tokenQuoteAccount],
            instructions: preInstructions,
        } = await getOrCreateATAs(this.rpc, owner, [
            {
                mint: poolConfigState.quoteMint,
                owner: owner.address,
                tokenProgram: tokenQuoteProgram,
            },
        ])

        return {
            accounts: {
                ...(await this.programAccounts()),
                config: virtualPool.poolState.config,
                virtualPool: pool,
                tokenQuoteAccount,
                quoteVault: virtualPool.poolState.quoteVault,
                quoteMint: poolConfigState.quoteMint,
                tokenQuoteProgram,
            },
            preInstructions,
            postInstructions: isNativeSol(poolConfigState.quoteMint)
                ? [await unwrapSOLInstruction(owner, owner.address)]
                : [],
        }
    }
}
