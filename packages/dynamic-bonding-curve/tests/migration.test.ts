import {
    generateKeyPairSigner,
    isSignerRole,
    type Address,
    type KeyPairSigner,
} from '@solana/kit'
import type { LiteSVM } from 'litesvm'
import { beforeEach, describe, expect, test } from 'vitest'
import {
    DAMM_V1_MIGRATION_FEE_ADDRESS,
    DAMM_V1_PROGRAM_ID,
    DAMM_V2_MIGRATION_FEE_ADDRESS,
    DammV2BaseFeeMode,
    DammV2DynamicFeeMode,
    deriveDammV1PoolAddress,
    deriveDbcPoolAddress,
    DYNAMIC_BONDING_CURVE_PROGRAM_ID,
    DynamicBondingCurveClient,
    MigratedCollectFeeMode,
    MigratedTransferFeeAuthorityOption,
    NATIVE_MINT,
    TokenType,
    TransferFeeWithheldAuthority,
    VAULT_PROGRAM_ID,
} from '../src'
import {
    deriveDammV1LockEscrowAddress,
    deriveVaultPdas,
} from '../src/helpers/pda'
import { buildTestCurveConfig, fundSol } from './utils/common'
import { createSvmRpc } from './utils/rpc'
import { initializeSVM, sendTransaction } from './utils/svm'
import { createNativeMint } from './utils/token'

const TOKEN_NAME = 'TEST'
const TOKEN_SYMBOL = 'TEST'
const TOKEN_URI =
    'https://ipfs.io/ipfs/QmdcU6CRSNr6qYmyQAGjvFyZajEs9W1GH51rddCFw7S6p2'

const dammV1Config = DAMM_V1_MIGRATION_FEE_ADDRESS[0]
const dammV2Config = DAMM_V2_MIGRATION_FEE_ADDRESS[0]

describe(
    'migration + post-migration endpoints (transaction build)',
    { timeout: 60000 },
    () => {
        let svm: LiteSVM
        let partner: KeyPairSigner
        let poolCreator: KeyPairSigner
        let dbcClient: DynamicBondingCurveClient
        let config: KeyPairSigner
        let baseMint: KeyPairSigner
        let pool: Address

        beforeEach(async () => {
            svm = initializeSVM()
            createNativeMint(svm)
            partner = await generateKeyPairSigner()
            poolCreator = await generateKeyPairSigner()
            config = await generateKeyPairSigner()
            baseMint = await generateKeyPairSigner()

            for (const account of [partner, poolCreator]) {
                fundSol(svm, account.address)
            }

            dbcClient = new DynamicBondingCurveClient(createSvmRpc(svm))

            const curveConfig = buildTestCurveConfig()

            const { instructions: createConfigInstructions } =
                await dbcClient.partner.createConfig({
                    config,
                    feeClaimer: partner.address,
                    leftoverReceiver: partner.address,
                    payer: partner,
                    quoteMint: NATIVE_MINT,
                    ...curveConfig,
                })
            await sendTransaction(svm, createConfigInstructions, partner)

            const { instructions: createPoolInstructions } =
                await dbcClient.creator.createPool({
                    baseMint,
                    config: config.address,
                    name: TOKEN_NAME,
                    symbol: TOKEN_SYMBOL,
                    uri: TOKEN_URI,
                    payer: poolCreator,
                    poolCreator,
                })
            await sendTransaction(svm, createPoolInstructions, poolCreator)

            pool = await deriveDbcPoolAddress(
                NATIVE_MINT,
                baseMint.address,
                config.address
            )
        })

        test('createLocker builds a transaction', async () => {
            const tx = await dbcClient.migration.createLocker({
                pool,
                payer: poolCreator,
            })
            expect(tx.instructions.length).toBeGreaterThan(0)
        })

        test('withdrawLeftover does not ask the leftover receiver to sign for a mint without a transfer fee', async () => {
            const tx = await dbcClient.migration.withdrawLeftover({
                pool,
                payer: partner,
            })
            const withdrawIx = tx.instructions.find(
                (ix) => ix.programAddress === DYNAMIC_BONDING_CURVE_PROGRAM_ID
            )
            expect(withdrawIx).toBeDefined()
            const leftoverReceiver = withdrawIx!.accounts?.find(
                (account) => account.address === partner.address
            )
            expect(
                leftoverReceiver && isSignerRole(leftoverReceiver.role)
            ).toBe(false)
        })

        test('createDammV1MigrationMetadata builds a transaction', async () => {
            const tx = await dbcClient.migration.createDammV1MigrationMetadata({
                virtualPool: pool,
                config: config.address,
                payer: poolCreator,
            })
            expect(tx.instructions.length).toBeGreaterThan(0)
        })

        test('migrateToDammV1 builds a transaction', async () => {
            const tx = await dbcClient.migration.migrateToDammV1({
                pool,
                dammConfig: dammV1Config,
                payer: poolCreator,
            })
            expect(tx.instructions.length).toBeGreaterThan(0)
        })

        test('migrateToDammV1 initializes a vault whose address holds lamports and no data', async () => {
            const { vaultPda } = await deriveVaultPdas(baseMint.address)
            fundSol(svm, vaultPda)

            const tx = await dbcClient.migration.migrateToDammV1({
                pool,
                dammConfig: dammV1Config,
                payer: poolCreator,
            })
            expect(
                tx.instructions.filter(
                    (ix) => ix.programAddress === VAULT_PROGRAM_ID
                )
            ).toHaveLength(2)
        })

        test('lockDammV1LpToken builds transactions for creator and partner', async () => {
            const creatorTx = await dbcClient.migration.lockDammV1LpToken({
                pool,
                dammConfig: dammV1Config,
                payer: poolCreator,
                isPartner: false,
            })
            const partnerTx = await dbcClient.migration.lockDammV1LpToken({
                pool,
                dammConfig: dammV1Config,
                payer: partner,
                isPartner: true,
            })
            expect(creatorTx.instructions.length).toBeGreaterThan(0)
            expect(partnerTx.instructions.length).toBeGreaterThan(0)
        })

        test('lockDammV1LpToken creates a lock escrow whose address holds lamports and no data', async () => {
            const dammPool = await deriveDammV1PoolAddress(
                dammV1Config,
                baseMint.address,
                NATIVE_MINT
            )
            fundSol(
                svm,
                await deriveDammV1LockEscrowAddress(
                    dammPool,
                    poolCreator.address
                )
            )

            const tx = await dbcClient.migration.lockDammV1LpToken({
                pool,
                dammConfig: dammV1Config,
                payer: poolCreator,
                isPartner: false,
            })
            expect(
                tx.instructions.filter(
                    (ix) => ix.programAddress === DAMM_V1_PROGRAM_ID
                )
            ).toHaveLength(1)
        })

        test('claimDammV1LpToken builds transactions for creator and partner', async () => {
            const creatorTx = await dbcClient.migration.claimDammV1LpToken({
                pool,
                dammConfig: dammV1Config,
                payer: poolCreator,
                isPartner: false,
            })
            const partnerTx = await dbcClient.migration.claimDammV1LpToken({
                pool,
                dammConfig: dammV1Config,
                payer: partner,
                isPartner: true,
            })
            expect(creatorTx.instructions.length).toBeGreaterThan(0)
            expect(partnerTx.instructions.length).toBeGreaterThan(0)
        })

        test('migrateToDammV2 builds a transaction with position NFT keypairs', async () => {
            const result = await dbcClient.migration.migrateToDammV2({
                pool,
                dammConfig: dammV2Config,
                payer: poolCreator,
            })
            const migrateIx = result.instructions.find(
                (ix) => ix.programAddress === DYNAMIC_BONDING_CURVE_PROGRAM_ID
            )
            expect(migrateIx).toBeDefined()
            // the DAMM v2 config is remaining account 0, after the 25 named accounts
            expect(migrateIx!.accounts?.[25]?.address).toBe(dammV2Config)
            for (const keypair of [
                result.firstPositionNftKeypair,
                result.secondPositionNftKeypair,
            ]) {
                const nftMint = migrateIx!.accounts?.find(
                    (account) => account.address === keypair.address
                )
                expect(nftMint && isSignerRole(nftMint.role)).toBe(true)
            }
        })

        test('partnerWithdrawSurplus builds a transaction', async () => {
            const tx = await dbcClient.partner.partnerWithdrawSurplus({
                feeClaimer: partner,
                pool,
            })
            expect(tx.instructions.length).toBeGreaterThan(0)
        })

        test('creatorWithdrawSurplus builds a transaction', async () => {
            const tx = await dbcClient.creator.creatorWithdrawSurplus({
                creator: poolCreator,
                pool,
            })
            expect(tx.instructions.length).toBeGreaterThan(0)
        })

        test('partnerWithdrawMigrationFee builds a transaction', async () => {
            const tx = await dbcClient.partner.partnerWithdrawMigrationFee({
                pool,
                sender: partner,
            })
            expect(tx.instructions.length).toBeGreaterThan(0)
        })

        test('creatorWithdrawMigrationFee builds a transaction', async () => {
            const tx = await dbcClient.creator.creatorWithdrawMigrationFee({
                pool,
                sender: poolCreator,
            })
            expect(tx.instructions.length).toBeGreaterThan(0)
        })

        test('claimPartnerPoolCreationFee builds a transaction', async () => {
            const tx = await dbcClient.partner.claimPartnerPoolCreationFee({
                pool,
                feeClaimer: partner,
                feeReceiver: partner.address,
            })
            expect(tx.instructions.length).toBeGreaterThan(0)
        })

        test('transferPoolCreator rejects the current creator as the new creator', async () => {
            await expect(
                dbcClient.creator.transferPoolCreator({
                    pool,
                    creator: poolCreator,
                    newCreator: poolCreator.address,
                })
            ).rejects.toThrow('newCreator must differ from creator')
        })

        test('transferPoolCreator builds a transaction', async () => {
            const newCreator = await generateKeyPairSigner()
            const tx = await dbcClient.creator.transferPoolCreator({
                pool,
                creator: poolCreator,
                newCreator: newCreator.address,
            })
            expect(tx.instructions.length).toBeGreaterThan(0)
        })
    }
)

describe(
    'withdrawLeftover with a base transfer fee',
    { timeout: 60000 },
    () => {
        test("withdrawLeftover attaches the leftover receiver's signer when the base mint charges a transfer fee", async () => {
            const svm = initializeSVM()
            createNativeMint(svm)
            const [partner, poolCreator, config, baseMint] = await Promise.all(
                Array.from({ length: 4 }, generateKeyPairSigner)
            )
            for (const account of [partner, poolCreator]) {
                fundSol(svm, account.address)
            }
            const dbcClient = new DynamicBondingCurveClient(createSvmRpc(svm))

            const curveConfig = buildTestCurveConfig({
                migratedPoolFee: {
                    collectFeeMode: MigratedCollectFeeMode.Compounding,
                    dynamicFee: DammV2DynamicFeeMode.Enabled,
                    poolFeeBps: 120,
                    compoundingFeeBps: 0,
                    baseFeeMode: DammV2BaseFeeMode.FeeTimeSchedulerLinear,
                },
            })
            curveConfig.tokenType = TokenType.Token2022
            const { instructions: createConfigInstructions } =
                await dbcClient.partner.createConfig2({
                    config,
                    feeClaimer: partner.address,
                    leftoverReceiver: partner.address,
                    payer: partner,
                    quoteMint: NATIVE_MINT,
                    transferFeeParameters: {
                        transferFeeBasisPoints: 250,
                        withheldAuthority: TransferFeeWithheldAuthority.Partner,
                        migratedTransferFeeAuthorityOption:
                            MigratedTransferFeeAuthorityOption.Immutable,
                    },
                    ...curveConfig,
                })
            await sendTransaction(svm, createConfigInstructions, partner)

            const { instructions: createPoolInstructions } =
                await dbcClient.creator.createPool({
                    baseMint,
                    config: config.address,
                    name: TOKEN_NAME,
                    symbol: TOKEN_SYMBOL,
                    uri: TOKEN_URI,
                    payer: poolCreator,
                    poolCreator,
                })
            await sendTransaction(svm, createPoolInstructions, poolCreator)
            const pool = await deriveDbcPoolAddress(
                NATIVE_MINT,
                baseMint.address,
                config.address
            )

            const receiverAccount = async (
                leftoverReceiver?: KeyPairSigner
            ) => {
                const { instructions } =
                    await dbcClient.migration.withdrawLeftover({
                        pool,
                        payer: poolCreator,
                        leftoverReceiver,
                    })
                const withdrawIx = instructions.find(
                    (ix) =>
                        ix.programAddress === DYNAMIC_BONDING_CURVE_PROGRAM_ID
                )
                return withdrawIx!.accounts!.find(
                    (account) => account.address === partner.address
                )!
            }

            const withoutSigner = await receiverAccount()
            expect(isSignerRole(withoutSigner.role)).toBe(true)
            expect('signer' in withoutSigner).toBe(false)

            const withSigner = await receiverAccount(partner)
            expect(isSignerRole(withSigner.role)).toBe(true)
            expect('signer' in withSigner && withSigner.signer).toBe(partner)
        })
    }
)
