import { lamports, type Address } from '@solana/kit'
import type { LiteSVM } from 'litesvm'
import {
    BaseFeeMode,
    buildCurve,
    buildCurveWithCustomSqrtPrices,
    ConfigParameters,
    createSqrtPrices,
    DammV2BaseFeeMode,
    DammV2DynamicFeeMode,
    MigratedCollectFeeMode,
    MigratedPoolFeeConfig,
    MigrationFeeOption,
    MigrationOption,
    TokenDecimal,
    TokenAuthorityOption,
    TokenType,
} from '../../src'
import { curveBaseParams } from './curve'

const LAMPORTS_PER_SOL = 1_000_000_000n

export function fundSol(
    svm: LiteSVM,
    address: Address,
    solAmount: bigint = 10n
): void {
    svm.airdrop(address, lamports(solAmount * LAMPORTS_PER_SOL))
}

/** A three-segment curve with an exponential fee schedule, used by the tests that send transactions. */
export function buildTestCurveConfig(options?: {
    migratedPoolFee?: MigratedPoolFeeConfig
    creatorTradingFeePercentage?: number
}): ConfigParameters {
    const customPrices = [0.000000001, 0.00000000105, 0.000000002, 0.000001]
    const tokenBaseDecimal = TokenDecimal.SIX
    const tokenQuoteDecimal = TokenDecimal.NINE
    const sqrtPrices = createSqrtPrices(
        customPrices,
        tokenBaseDecimal,
        tokenQuoteDecimal
    )
    const liquidityWeights = [2, 1, 1]

    return buildCurveWithCustomSqrtPrices({
        ...curveBaseParams({
            token: {
                tokenBaseDecimal,
                tokenQuoteDecimal,
                tokenAuthorityOption:
                    TokenAuthorityOption.PartnerUpdateAuthority,
                leftover: 1000,
            },
            fee: {
                baseFeeParams: {
                    baseFeeMode: BaseFeeMode.FeeSchedulerExponential,
                    feeSchedulerParam: {
                        startingFeeBps: 9000,
                        endingFeeBps: 120,
                        numberOfPeriod: 60,
                        totalDuration: 60,
                    },
                },
                dynamicFeeEnabled: true,
                poolCreationFee: 1,
                creatorTradingFeePercentage:
                    options?.creatorTradingFeePercentage ?? 0,
            },
            migration: {
                migrationOption: MigrationOption.MET_DAMM_V2,
                migrationFeeOption: MigrationFeeOption.Customizable,
                migrationFee: {
                    feePercentage: 10,
                    creatorFeePercentage: 50,
                },
                migratedPoolFee: options?.migratedPoolFee ?? {
                    collectFeeMode: MigratedCollectFeeMode.QuoteToken,
                    dynamicFee: DammV2DynamicFeeMode.Enabled,
                    poolFeeBps: 120,
                    baseFeeMode: DammV2BaseFeeMode.FeeTimeSchedulerLinear,
                },
            },
        }),
        sqrtPrices,
        liquidityWeights,
    })
}

/**
 * A Token-2022 base, constant supply, no vesting and a compounding customizable
 * migration: the shape a config needs when its quote mint carries a transfer fee.
 */
export function buildTransferFeeQuoteCurveConfig(): ConfigParameters {
    return buildCurve({
        ...curveBaseParams({
            token: { tokenType: TokenType.Token2022 },
            migration: {
                migrationOption: MigrationOption.MET_DAMM_V2,
                migrationFeeOption: MigrationFeeOption.Customizable,
                migrationFee: { feePercentage: 0, creatorFeePercentage: 0 },
                migratedPoolFee: {
                    collectFeeMode: MigratedCollectFeeMode.Compounding,
                    dynamicFee: 0,
                    poolFeeBps: 100,
                    compoundingFeeBps: 0,
                },
            },
        }),
        percentageSupplyOnMigration: 20,
        migrationQuoteThreshold: 50,
    })
}
