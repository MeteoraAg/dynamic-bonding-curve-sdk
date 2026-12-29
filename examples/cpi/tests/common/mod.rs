// Each test file uses part of this module.
#![allow(dead_code)]

use anchor_lang::{
    prelude::*,
    solana_program::{
        instruction::Instruction,
        program_pack::{IsInitialized, Pack},
    },
    AccountDeserialize, Discriminator, InstructionData,
};
use anchor_spl::{
    associated_token::get_associated_token_address_with_program_id,
    token::spl_token,
    token_2022::spl_token_2022::{self, state::Account as TokenAccount},
};
use cpi_example::{
    accounts,
    dynamic_bonding_curve::{
        self,
        accounts::VirtualPool,
        types::{
            BaseFeeParameters, ConfigParameters, InitializePoolParameters,
            LiquidityDistributionParameters, LiquidityVestingInfoParams, LockedVestingParams,
            MigratedPoolFee, MigratedPoolMarketCapFeeSchedulerParams, MigrationFee,
            PoolFeeParameters, PoolState, SwapParameters2, TokenSupplyParams,
        },
    },
    instruction,
};
use litesvm::{
    types::{FailedTransactionMetadata, TransactionMetadata},
    LiteSVM,
};
use litesvm_token::{get_spl_account, CreateAssociatedTokenAccount, CreateMint, MintTo};
use solana_keypair::Keypair;
use solana_signer::Signer;
use solana_transaction::{InstructionError, Transaction, TransactionError};

pub const TOKENS: u64 = 1_000_000;
pub const MIGRATION_THRESHOLD: u64 = 500_000 * TOKENS;
pub const TOKEN_SUPPLY: u64 = 10_000_000 * TOKENS;
pub const POOL_CREATION_FEE: u64 = 10_000_000;

pub const METADATA_PROGRAM: Pubkey = pubkey!("metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s");
pub const DAMM_V2_PROGRAM: Pubkey = pubkey!("cpamdpZCGKUy5JxQXB4dcpGPiikHawvSWAd6mEn1sGG");
pub const LOCKER_PROGRAM: Pubkey = pubkey!("LocpQgucEQHbqNABEYvBvwoxCPsSbG91A1QaQhQQqjn");
pub const HOOK_PROGRAM: Pubkey = pubkey!("EBZDYx7599krFc4m2govwBdZcicr4GgepqC78m71nsHS");
pub const COMPUTE_BUDGET: Pubkey = pubkey!("ComputeBudget111111111111111111111111111111");

const PARTIAL_FILL: u8 = 1;
const SQRT_PRICE_ONE: u128 = 1 << 64;

pub type TransactionResult =
    std::result::Result<TransactionMetadata, Box<FailedTransactionMetadata>>;

/// The programs and a quote mint, which is a Token 2022 mint.
pub struct Market {
    pub svm: LiteSVM,
    pub quote: Token,
    minter: Keypair,
}

#[derive(Clone, Copy)]
pub struct Token {
    pub mint: Pubkey,
    pub program: Pubkey,
}

impl Token {
    /// The owner's associated token account.
    pub fn account(&self, owner: &Pubkey) -> Pubkey {
        get_associated_token_address_with_program_id(owner, &self.mint, &self.program)
    }
}

#[derive(Clone, Copy)]
pub struct Pool {
    pub address: Pubkey,
    pub config: Pubkey,
    pub base: Token,
    pub base_vault: Pubkey,
    pub quote_vault: Pubkey,
}

/// A pool of an SPL Token with its partner and creator.
pub struct Launch {
    pub market: Market,
    pub partner: Keypair,
    pub creator: Keypair,
    pub pool: Pool,
}

impl Launch {
    pub fn new(config_parameters: ConfigParameters) -> Self {
        let mut market = Market::new();
        let partner = market.funded_wallet(0);
        let creator = market.funded_wallet(0);
        let config = market.create_config(&partner, config_parameters);
        let pool = market.create_pool(config, &creator);
        Self {
            market,
            partner,
            creator,
            pool,
        }
    }
}

impl Market {
    pub fn new() -> Self {
        let mut svm = LiteSVM::new();
        // A pool cannot be traded at timestamp 0, where LiteSVM starts.
        let mut clock = svm.get_sysvar::<Clock>();
        clock.unix_timestamp = 1_700_000_000;
        svm.set_sysvar(&clock);

        let example = env!("CARGO_MANIFEST_DIR");
        let fixtures = format!("{example}/../../packages/dynamic-bonding-curve/tests/fixtures");
        svm.add_program_from_file(
            cpi_example::ID,
            format!("{example}/target/deploy/cpi_example.so"),
        )
        .expect("run `cargo build-sbf --arch v3` first");
        for (program, file) in [
            (dynamic_bonding_curve::ID, "dynamic_bonding_curve"),
            (METADATA_PROGRAM, "metaplex"),
            (DAMM_V2_PROGRAM, "cp_amm"),
            (LOCKER_PROGRAM, "locker"),
            (HOOK_PROGRAM, "transfer_hook_counter"),
        ] {
            svm.add_program_from_file(program, format!("{fixtures}/{file}.so"))
                .unwrap();
        }
        // DBC borrows rent from its pool authority while it migrates a pool.
        svm.airdrop(&pool_authority(), 1_000_000_000).unwrap();

        let minter = Keypair::new();
        svm.airdrop(&minter.pubkey(), 10_000_000_000).unwrap();
        let quote_mint = CreateMint::new(&mut svm, &minter)
            .decimals(6)
            .token_program_id(&spl_token_2022::ID)
            .send()
            .unwrap();

        Self {
            svm,
            quote: Token {
                mint: quote_mint,
                program: spl_token_2022::ID,
            },
            minter,
        }
    }

    /// A wallet with SOL and `amount` of the quote token.
    pub fn funded_wallet(&mut self, amount: u64) -> Keypair {
        let wallet = Keypair::new();
        self.svm.airdrop(&wallet.pubkey(), 1_000_000_000).unwrap();
        let quote = self.quote;
        let account = self.create_token_account(&wallet.pubkey(), &quote);
        MintTo::new(&mut self.svm, &self.minter, &quote.mint, &account, amount)
            .token_program_id(&quote.program)
            .send()
            .unwrap();
        wallet
    }

    pub fn create_token_account(&mut self, owner: &Pubkey, token: &Token) -> Pubkey {
        CreateAssociatedTokenAccount::new(&mut self.svm, &self.minter, &token.mint)
            .owner(owner)
            .token_program_id(&token.program)
            .send()
            .unwrap()
    }

    pub fn balance(&self, token: &Token, owner: &Pubkey) -> u64 {
        self.amount(&token.account(owner))
    }

    pub fn amount(&self, token_account: &Pubkey) -> u64 {
        get_spl_account::<TokenAccount>(&self.svm, token_account)
            .unwrap()
            .amount
    }

    pub fn mint<T: Pack + IsInitialized>(&self, mint: &Pubkey) -> T {
        let account = self.svm.get_account(mint).unwrap();
        T::unpack_from_slice(&account.data[..T::LEN]).unwrap()
    }

    pub fn state<T: AccountDeserialize>(&self, address: &Pubkey) -> T {
        let account = self.svm.get_account(address).unwrap();
        T::try_deserialize(&mut account.data.as_slice()).unwrap()
    }

    /// The state of a pool of either kind.
    pub fn pool_state(&self, pool: &Pool) -> PoolState {
        let account = self.svm.get_account(&pool.address).unwrap();
        bytemuck::pod_read_unaligned::<VirtualPool>(
            &account.data[VirtualPool::DISCRIMINATOR.len()..],
        )
        .pool_state
    }

    pub fn create_config(
        &mut self,
        partner: &Keypair,
        config_parameters: ConfigParameters,
    ) -> Pubkey {
        let config = Keypair::new();
        let create_config = build(
            accounts::CreateConfig2 {
                config: config.pubkey(),
                fee_claimer: partner.pubkey(),
                leftover_receiver: partner.pubkey(),
                quote_mint: self.quote.mint,
                payer: partner.pubkey(),
                system_program: System::id(),
                dbc_event_authority: event_authority(),
                dbc_program: dynamic_bonding_curve::ID,
            },
            instruction::CreateConfig2 {
                config_parameters,
                transfer_fee_parameters: None,
            },
        );
        self.ok(create_config, &[partner, &config]);
        config.pubkey()
    }

    /// The addresses of the pool that `config` and `base_mint` make.
    pub fn pool(&self, config: Pubkey, base_mint: Pubkey, base_program: Pubkey) -> Pool {
        let quote_mint = self.quote.mint;
        let address = dbc_pda(&[
            b"pool",
            config.as_ref(),
            base_mint.max(quote_mint).as_ref(),
            base_mint.min(quote_mint).as_ref(),
        ]);
        let vault = |mint: Pubkey| dbc_pda(&[b"token_vault", mint.as_ref(), address.as_ref()]);

        Pool {
            address,
            config,
            base: Token {
                mint: base_mint,
                program: base_program,
            },
            base_vault: vault(base_mint),
            quote_vault: vault(quote_mint),
        }
    }

    pub fn create_pool(&mut self, config: Pubkey, creator: &Keypair) -> Pool {
        let base_mint = Keypair::new();
        let pool = self.pool(config, base_mint.pubkey(), spl_token::ID);
        let initialize = build(
            accounts::InitializeVirtualPoolWithSplToken {
                config,
                pool_authority: pool_authority(),
                creator: creator.pubkey(),
                base_mint: pool.base.mint,
                quote_mint: self.quote.mint,
                pool: pool.address,
                base_vault: pool.base_vault,
                quote_vault: pool.quote_vault,
                mint_metadata: metadata_address(&pool.base.mint),
                metadata_program: METADATA_PROGRAM,
                payer: creator.pubkey(),
                token_quote_program: self.quote.program,
                token_program: spl_token::ID,
                system_program: System::id(),
                dbc_event_authority: event_authority(),
                dbc_program: dynamic_bonding_curve::ID,
            },
            instruction::InitializeVirtualPoolWithSplToken {
                params: token_parameters(),
            },
        );
        self.ok(initialize, &[creator, &base_mint]);
        pool
    }

    pub fn swap_accounts(
        &self,
        pool: &Pool,
        payer: &Pubkey,
        (input, output): (&Token, &Token),
    ) -> accounts::Swap2 {
        accounts::Swap2 {
            pool_authority: pool_authority(),
            config: pool.config,
            pool: pool.address,
            input_token_account: input.account(payer),
            output_token_account: output.account(payer),
            base_vault: pool.base_vault,
            quote_vault: pool.quote_vault,
            base_mint: pool.base.mint,
            quote_mint: self.quote.mint,
            payer: *payer,
            token_base_program: pool.base.program,
            token_quote_program: self.quote.program,
            referral_token_account: None,
            dbc_event_authority: event_authority(),
            dbc_program: dynamic_bonding_curve::ID,
        }
    }

    pub fn swap(
        &self,
        pool: &Pool,
        payer: &Pubkey,
        tokens: (&Token, &Token),
        amount_in: u64,
        minimum_amount_out: u64,
    ) -> Instruction {
        build(
            self.swap_accounts(pool, payer, tokens),
            instruction::Swap2 {
                params: exact_in(amount_in, minimum_amount_out),
            },
        )
    }

    /// Buys and sells the base token, so that the pool earns fees in both tokens.
    pub fn trade(&mut self, pool: &Pool) {
        let trader = self.funded_wallet(100_000 * TOKENS);
        let (base, quote) = (pool.base, self.quote);
        self.create_token_account(&trader.pubkey(), &base);
        for (input, output, amount_in) in [
            (quote, base, 100_000 * TOKENS),
            (base, quote, 50_000 * TOKENS),
        ] {
            let swap = self.swap(pool, &trader.pubkey(), (&input, &output), amount_in, 0);
            self.ok(swap, &[&trader]);
        }
    }

    /// Buys up to the migration threshold, in the mode that takes only what the curve needs.
    pub fn complete_curve(&mut self, pool: &Pool) {
        let amount_in = 2 * MIGRATION_THRESHOLD;
        let buyer = self.funded_wallet(amount_in);
        let (base, quote) = (pool.base, self.quote);
        self.create_token_account(&buyer.pubkey(), &base);
        let mut params = exact_in(amount_in, 0);
        params.swap_mode = PARTIAL_FILL;
        let swap = build(
            self.swap_accounts(pool, &buyer.pubkey(), (&quote, &base)),
            instruction::Swap2 { params },
        );
        self.ok(swap, &[&buyer]);
        assert!(self.pool_state(pool).quote_reserve >= MIGRATION_THRESHOLD);
    }

    /// Sends the instruction. The first signer pays the fee.
    pub fn send(&mut self, instruction: Instruction, signers: &[&Keypair]) -> TransactionResult {
        self.svm.expire_blockhash();
        let mut compute_limit = vec![2];
        compute_limit.extend(1_400_000u32.to_le_bytes());
        let transaction = Transaction::new_signed_with_payer(
            &[
                Instruction::new_with_bytes(COMPUTE_BUDGET, &compute_limit, vec![]),
                instruction,
            ],
            Some(&signers[0].pubkey()),
            signers,
            self.svm.latest_blockhash(),
        );
        self.svm.send_transaction(transaction).map_err(Box::new)
    }

    pub fn ok(&mut self, instruction: Instruction, signers: &[&Keypair]) -> TransactionMetadata {
        self.send(instruction, signers)
            .unwrap_or_else(|failure| panic!("{:#?}", failure))
    }
}

/// An instruction of the example program.
pub fn build(accounts: impl ToAccountMetas, data: impl InstructionData) -> Instruction {
    Instruction {
        program_id: cpi_example::ID,
        accounts: accounts.to_account_metas(None),
        data: data.data(),
    }
}

/// A starting price of 1, a 1% fee in the output token, half of the trading fee and of the 10%
/// migration fee for the creator, and a DAMM v2 migration with all liquidity locked.
pub fn config_parameters() -> ConfigParameters {
    let no_vesting = LiquidityVestingInfoParams {
        vesting_percentage: 0,
        bps_per_period: 0,
        number_of_periods: 0,
        cliff_duration_from_migration_time: 0,
        frequency: 0,
    };

    ConfigParameters {
        pool_fees: PoolFeeParameters {
            base_fee: BaseFeeParameters {
                // Of 1,000,000,000.
                cliff_fee_numerator: 10_000_000,
                first_factor: 0,
                second_factor: 0,
                third_factor: 0,
                base_fee_mode: 0,
            },
            dynamic_fee: None,
        },
        collect_fee_mode: 1,
        migration_option: 1,
        activation_type: 0,
        token_type: 0,
        token_decimal: 6,
        partner_liquidity_percentage: 0,
        partner_permanent_locked_liquidity_percentage: 50,
        creator_liquidity_percentage: 0,
        creator_permanent_locked_liquidity_percentage: 50,
        migration_quote_threshold: MIGRATION_THRESHOLD,
        sqrt_start_price: SQRT_PRICE_ONE,
        locked_vesting: LockedVestingParams {
            amount_per_period: 0,
            cliff_duration_from_migration_time: 0,
            frequency: 0,
            number_of_period: 0,
            cliff_unlock_amount: 0,
        },
        // Customizable.
        migration_fee_option: 6,
        token_supply: Some(TokenSupplyParams {
            pre_migration_token_supply: TOKEN_SUPPLY,
            post_migration_token_supply: TOKEN_SUPPLY,
        }),
        creator_trading_fee_percentage: 50,
        token_update_authority: 1,
        migration_fee: MigrationFee {
            fee_percentage: 10,
            creator_fee_percentage: 50,
        },
        migrated_pool_fee: MigratedPoolFee {
            collect_fee_mode: 0,
            dynamic_fee: 0,
            pool_fee_bps: 100,
        },
        pool_creation_fee: POOL_CREATION_FEE,
        partner_liquidity_vesting_info: no_vesting,
        creator_liquidity_vesting_info: no_vesting,
        migrated_pool_base_fee_mode: 0,
        migrated_pool_market_cap_fee_scheduler_params: MigratedPoolMarketCapFeeSchedulerParams {
            number_of_period: 0,
            sqrt_price_step_bps: 0,
            scheduler_expiration_duration: 0,
            reduction_factor: 0,
        },
        enable_first_swap_with_min_fee: false,
        compounding_fee_bps: 0,
        padding: [0; 2],
        curve: vec![LiquidityDistributionParameters {
            sqrt_price: 2 * SQRT_PRICE_ONE,
            liquidity: u128::from(1_000_000 * TOKENS) << 64,
        }],
    }
}

pub fn token_parameters() -> InitializePoolParameters {
    InitializePoolParameters {
        name: "Example".to_string(),
        symbol: "EXAMPLE".to_string(),
        uri: "https://example.com/token.json".to_string(),
    }
}

pub fn exact_in(amount_in: u64, minimum_amount_out: u64) -> SwapParameters2 {
    SwapParameters2 {
        amount_0: amount_in,
        amount_1: minimum_amount_out,
        swap_mode: 0,
    }
}

pub fn pool_authority() -> Pubkey {
    dbc_pda(&[b"pool_authority"])
}

pub fn event_authority() -> Pubkey {
    dbc_pda(&[b"__event_authority"])
}

pub fn dbc_pda(seeds: &[&[u8]]) -> Pubkey {
    pda(&dynamic_bonding_curve::ID, seeds)
}

pub fn pda(program: &Pubkey, seeds: &[&[u8]]) -> Pubkey {
    Pubkey::find_program_address(seeds, program).0
}

pub fn metadata_address(mint: &Pubkey) -> Pubkey {
    pda(
        &METADATA_PROGRAM,
        &[b"metadata", METADATA_PROGRAM.as_ref(), mint.as_ref()],
    )
}

pub fn replace_account(instruction: &mut Instruction, from: Pubkey, to: Pubkey) {
    for account in &mut instruction.accounts {
        if account.pubkey == from {
            account.pubkey = to;
        }
    }
}

/// The error of the instruction that follows the compute limit.
pub fn assert_custom_error(failure: Box<FailedTransactionMetadata>, error: impl Into<u32>) {
    assert_eq!(
        failure.err,
        TransactionError::InstructionError(1, InstructionError::Custom(error.into())),
        "{:#?}",
        failure.meta.logs,
    );
}
