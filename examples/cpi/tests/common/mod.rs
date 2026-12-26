use anchor_lang::{prelude::*, solana_program::instruction::Instruction, InstructionData};
use anchor_spl::{
    associated_token::get_associated_token_address_with_program_id,
    token::spl_token,
    token_2022::spl_token_2022::{self, state::Account as TokenAccount},
};
use cpi_example::dynamic_bonding_curve::{
    self,
    client::{accounts, args},
    types::{
        BaseFeeParameters, ConfigParameters, LiquidityDistributionParameters,
        LiquidityVestingInfoParams, LockedVestingParams, MigratedPoolFee,
        MigratedPoolMarketCapFeeSchedulerParams, MigrationFee, PoolFeeParameters,
    },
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

pub const METADATA_PROGRAM: Pubkey = pubkey!("metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s");

const SQRT_PRICE_ONE: u128 = 1 << 64;

/// A config with a starting price of 1, a 1% fee in the output token and half of the trading fee
/// for the pool's creator. The base mint of its pools is an SPL Token mint, the quote mint a
/// Token 2022 mint.
pub struct Market {
    pub svm: LiteSVM,
    pub config: Pubkey,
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
    pub base: Token,
    pub base_vault: Pubkey,
    pub quote_vault: Pubkey,
    pub metadata: Pubkey,
}

impl Market {
    pub fn new() -> Self {
        let mut svm = LiteSVM::new();
        let example = env!("CARGO_MANIFEST_DIR");
        let fixtures = format!("{example}/../../packages/dynamic-bonding-curve/tests/fixtures");
        svm.add_program_from_file(
            cpi_example::ID,
            format!("{example}/target/deploy/cpi_example.so"),
        )
        .expect("run `cargo build-sbf` first");
        svm.add_program_from_file(
            dynamic_bonding_curve::ID,
            format!("{fixtures}/dynamic_bonding_curve.so"),
        )
        .unwrap();
        svm.add_program_from_file(METADATA_PROGRAM, format!("{fixtures}/metaplex.so"))
            .unwrap();

        let minter = Keypair::new();
        svm.airdrop(&minter.pubkey(), 10_000_000_000).unwrap();
        let quote_mint = CreateMint::new(&mut svm, &minter)
            .decimals(6)
            .token_program_id(&spl_token_2022::ID)
            .send()
            .unwrap();

        let config = Keypair::new();
        let mut market = Self {
            svm,
            config: config.pubkey(),
            quote: Token {
                mint: quote_mint,
                program: spl_token_2022::ID,
            },
            minter,
        };
        market.create_config(&config);
        market
    }

    fn create_config(&mut self, config: &Keypair) {
        let partner = self.funded_wallet(0);
        let no_vesting = LiquidityVestingInfoParams {
            vesting_percentage: 0,
            bps_per_period: 0,
            number_of_periods: 0,
            cliff_duration_from_migration_time: 0,
            frequency: 0,
        };

        let instruction = Instruction {
            program_id: dynamic_bonding_curve::ID,
            accounts: accounts::CreateConfig2 {
                config: config.pubkey(),
                fee_claimer: partner.pubkey(),
                leftover_receiver: partner.pubkey(),
                quote_mint: self.quote.mint,
                payer: partner.pubkey(),
                system_program: System::id(),
                event_authority: event_authority(),
                program: dynamic_bonding_curve::ID,
            }
            .to_account_metas(None),
            data: args::CreateConfig2 {
                config_parameters: ConfigParameters {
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
                    migration_quote_threshold: 500_000 * TOKENS,
                    sqrt_start_price: SQRT_PRICE_ONE,
                    locked_vesting: LockedVestingParams {
                        amount_per_period: 0,
                        cliff_duration_from_migration_time: 0,
                        frequency: 0,
                        number_of_period: 0,
                        cliff_unlock_amount: 0,
                    },
                    migration_fee_option: 0,
                    token_supply: None,
                    creator_trading_fee_percentage: 50,
                    token_update_authority: 1,
                    migration_fee: MigrationFee {
                        fee_percentage: 0,
                        creator_fee_percentage: 0,
                    },
                    migrated_pool_fee: MigratedPoolFee {
                        collect_fee_mode: 0,
                        dynamic_fee: 0,
                        pool_fee_bps: 0,
                    },
                    pool_creation_fee: 0,
                    partner_liquidity_vesting_info: no_vesting,
                    creator_liquidity_vesting_info: no_vesting,
                    migrated_pool_base_fee_mode: 0,
                    migrated_pool_market_cap_fee_scheduler_params:
                        MigratedPoolMarketCapFeeSchedulerParams {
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
                },
                transfer_fee_parameters: None,
            }
            .data(),
        };
        self.send(instruction, &[&partner, config]).unwrap();
    }

    /// The addresses of the pool that the config and `base_mint` make.
    pub fn pool(&self, base_mint: Pubkey) -> Pool {
        let quote_mint = self.quote.mint;
        let address = dbc_pda(&[
            b"pool",
            self.config.as_ref(),
            base_mint.max(quote_mint).as_ref(),
            base_mint.min(quote_mint).as_ref(),
        ]);
        let vault = |mint: Pubkey| dbc_pda(&[b"token_vault", mint.as_ref(), address.as_ref()]);

        Pool {
            address,
            base: Token {
                mint: base_mint,
                program: spl_token::ID,
            },
            base_vault: vault(base_mint),
            quote_vault: vault(quote_mint),
            metadata: Pubkey::find_program_address(
                &[b"metadata", METADATA_PROGRAM.as_ref(), base_mint.as_ref()],
                &METADATA_PROGRAM,
            )
            .0,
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
        get_spl_account::<TokenAccount>(&self.svm, &token.account(owner))
            .unwrap()
            .amount
    }

    pub fn swap(
        &self,
        pool: &Pool,
        user: &Pubkey,
        (input, output): (&Token, &Token),
        amount_in: u64,
        minimum_amount_out: u64,
    ) -> Instruction {
        Instruction {
            program_id: cpi_example::ID,
            accounts: cpi_example::accounts::Swap {
                user: *user,
                input_token_account: input.account(user),
                output_token_account: output.account(user),
                config: self.config,
                pool: pool.address,
                pool_authority: pool_authority(),
                base_vault: pool.base_vault,
                quote_vault: pool.quote_vault,
                base_mint: pool.base.mint,
                quote_mint: self.quote.mint,
                token_base_program: pool.base.program,
                token_quote_program: self.quote.program,
                dbc_event_authority: event_authority(),
                dbc_program: dynamic_bonding_curve::ID,
            }
            .to_account_metas(None),
            data: cpi_example::instruction::Swap {
                amount_in,
                minimum_amount_out,
            }
            .data(),
        }
    }

    /// Sends the instruction. The first signer pays the fee.
    pub fn send(
        &mut self,
        instruction: Instruction,
        signers: &[&Keypair],
    ) -> std::result::Result<TransactionMetadata, Box<FailedTransactionMetadata>> {
        self.svm.expire_blockhash();
        let transaction = Transaction::new_signed_with_payer(
            &[instruction],
            Some(&signers[0].pubkey()),
            signers,
            self.svm.latest_blockhash(),
        );
        self.svm.send_transaction(transaction).map_err(Box::new)
    }
}

pub fn pool_authority() -> Pubkey {
    dbc_pda(&[b"pool_authority"])
}

pub fn event_authority() -> Pubkey {
    dbc_pda(&[b"__event_authority"])
}

fn dbc_pda(seeds: &[&[u8]]) -> Pubkey {
    Pubkey::find_program_address(seeds, &dynamic_bonding_curve::ID).0
}

pub fn replace_account(instruction: &mut Instruction, from: Pubkey, to: Pubkey) {
    for account in &mut instruction.accounts {
        if account.pubkey == from {
            account.pubkey = to;
        }
    }
}

pub fn assert_custom_error(failure: Box<FailedTransactionMetadata>, error: impl Into<u32>) {
    assert_eq!(
        failure.err,
        TransactionError::InstructionError(0, InstructionError::Custom(error.into())),
        "{:#?}",
        failure.meta.logs,
    );
}
