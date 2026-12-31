//! Shared LiteSVM setup for the quote parity tests.
use anchor_lang::solana_program::instruction::{AccountMeta, Instruction};
use anchor_lang::solana_program::pubkey::Pubkey;
use anchor_lang::{
    pubkey, system_program, AccountDeserialize, AnchorDeserialize, Discriminator, InstructionData,
    ToAccountMetas,
};
use anchor_spl::associated_token::get_associated_token_address_with_program_id;
use anchor_spl::associated_token::spl_associated_token_account::instruction::create_associated_token_account_idempotent;
use anchor_spl::token_2022::spl_token_2022::{
    self, extension::transfer_fee::instruction::initialize_transfer_fee_config,
    extension::ExtensionType, instruction::initialize_mint2, instruction::mint_to,
    state::Mint as MintState,
};
use dynamic_bonding_curve_commons::dynamic_bonding_curve::client::{accounts, args};
use dynamic_bonding_curve_commons::dynamic_bonding_curve::{events, types};
use dynamic_bonding_curve_commons::*;
use litesvm::types::{FailedTransactionMetadata, TransactionMetadata};
use litesvm::LiteSVM;
use solana_clock::Clock;
use solana_keypair::Keypair;
use solana_program_pack::Pack;
use solana_signer::Signer;
use solana_transaction::Transaction;

fn program_so_path() -> String {
    std::env::var("DBC_SO_PATH").unwrap_or_else(|_| {
        concat!(
            env!("CARGO_MANIFEST_DIR"),
            "/../tests/fixtures/dynamic_bonding_curve.so"
        )
        .to_string()
    })
}

const METADATA_PROGRAM_ID: Pubkey = pubkey!("metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s");
const HOOK_PROGRAM_ID: Pubkey = pubkey!("EBZDYx7599krFc4m2govwBdZcicr4GgepqC78m71nsHS");
const COMPUTE_BUDGET_ID: Pubkey = pubkey!("ComputeBudget111111111111111111111111111111");
const INSTRUCTIONS_SYSVAR_ID: Pubkey = pubkey!("Sysvar1nstructions1111111111111111111111111");

pub const SQRT_PRICE_ONE: u128 = ONE_Q64;
pub const ONE_PERCENT: u64 = FEE_DENOMINATOR / 100;
pub const TOKEN: u64 = 1_000_000;
pub const MIGRATION_QUOTE_THRESHOLD: u64 = 1_000_000 * TOKEN;
const SWAPPER_QUOTE: u64 = 100_000_000 * TOKEN;
const TOKEN_SUPPLY: u64 = 10_000_000 * TOKEN;

#[derive(Clone, Copy, PartialEq)]
pub enum BaseToken {
    Spl,
    Token2022,
    TransferFee,
    TransferHook,
}

#[derive(Clone, Copy, PartialEq)]
pub enum QuoteToken {
    Spl,
    Token2022,
    TransferFee,
}

#[derive(Clone, Copy)]
pub struct Swap {
    pub mode: SwapMode,
    /// The output of an exact-out swap and the input of the others.
    pub amount: u64,
    pub sell: bool,
    pub referral: bool,
}

pub fn buy(mode: SwapMode, amount: u64) -> Swap {
    Swap {
        mode,
        amount,
        sell: false,
        referral: false,
    }
}

pub fn sell(mode: SwapMode, amount: u64) -> Swap {
    Swap {
        sell: true,
        ..buy(mode, amount)
    }
}

/// The amounts both swap events report.
#[derive(Debug)]
struct SwapEvent {
    swap_result: types::SwapResult2,
    included_transfer_fee_amount_in: u64,
    included_transfer_fee_amount_out: u64,
    excluded_transfer_fee_amount_out: u64,
}

pub struct Market {
    pub svm: LiteSVM,
    pub payer: Keypair,
    pub swapper: Keypair,
    pub config: Pubkey,
    pub pool: Pubkey,
    base: BaseToken,
    base_mint: Keypair,
    quote_mint: Pubkey,
    base_program: Pubkey,
    quote_program: Pubkey,
    token_badge: Option<Pubkey>,
    /// Passed to the quote and, with the instructions sysvar, to the swap.
    pub eligible_for_first_swap_with_min_fee: bool,
    /// The rate limiter needs the instructions sysvar.
    pub pass_instructions_sysvar: bool,
}

fn try_send(
    svm: &mut LiteSVM,
    ixs: &[Instruction],
    payer: &Keypair,
    signers: &[&Keypair],
) -> Result<TransactionMetadata, Box<FailedTransactionMetadata>> {
    let mut compute_limit = vec![2];
    compute_limit.extend(1_400_000u32.to_le_bytes());
    let mut instructions = vec![Instruction::new_with_bytes(
        COMPUTE_BUDGET_ID,
        &compute_limit,
        vec![],
    )];
    instructions.extend_from_slice(ixs);
    let tx = Transaction::new_signed_with_payer(
        &instructions,
        Some(&payer.pubkey()),
        signers,
        svm.latest_blockhash(),
    );
    let result = svm.send_transaction(tx);
    // An identical transaction would be rejected as a duplicate.
    svm.expire_blockhash();
    result.map_err(Box::new)
}

fn expect_sent(
    result: Result<TransactionMetadata, Box<FailedTransactionMetadata>>,
) -> TransactionMetadata {
    result.unwrap_or_else(|failed| {
        panic!(
            "transaction failed: {}\n{:#?}",
            failed.err, failed.meta.logs
        )
    })
}

fn send(svm: &mut LiteSVM, ixs: &[Instruction], payer: &Keypair, signers: &[&Keypair]) {
    expect_sent(try_send(svm, ixs, payer, signers));
}

fn emitted_event<E: AnchorDeserialize + Discriminator>(meta: &TransactionMetadata) -> Option<E> {
    meta.inner_instructions.iter().flatten().find_map(|ix| {
        // event CPI data: 8-byte event tag || event discriminator || event
        let event = ix
            .instruction
            .data
            .get(8..)?
            .strip_prefix(E::DISCRIMINATOR)?;
        E::try_from_slice(event).ok()
    })
}

fn funded_keypair(svm: &mut LiteSVM) -> Keypair {
    let keypair = Keypair::new();
    svm.airdrop(&keypair.pubkey(), 100_000_000_000).unwrap();
    keypair
}

fn create_quote_mint(svm: &mut LiteSVM, payer: &Keypair, quote: QuoteToken) -> (Pubkey, Pubkey) {
    let mint = Keypair::new();
    let program = match quote {
        QuoteToken::Spl => litesvm_token::TOKEN_ID,
        QuoteToken::Token2022 | QuoteToken::TransferFee => spl_token_2022::ID,
    };
    let space = match quote {
        QuoteToken::TransferFee => ExtensionType::try_calculate_account_len::<MintState>(&[
            ExtensionType::TransferFeeConfig,
        ])
        .unwrap(),
        _ => MintState::LEN,
    };
    let lamports = svm.minimum_balance_for_rent_exemption(space);
    let mut ixs = vec![solana_system_interface::instruction::create_account(
        &payer.pubkey(),
        &mint.pubkey(),
        lamports,
        space as u64,
        &program,
    )];
    if quote == QuoteToken::TransferFee {
        ixs.push(
            initialize_transfer_fee_config(
                &program,
                &mint.pubkey(),
                Some(&payer.pubkey()),
                Some(&payer.pubkey()),
                100,
                1_000_000_000,
            )
            .unwrap(),
        );
    }
    ixs.push(initialize_mint2(&program, &mint.pubkey(), &payer.pubkey(), None, 6).unwrap());
    send(svm, &ixs, payer, &[payer, &mint]);
    (mint.pubkey(), program)
}

/// Writes the badge that lets a config use a quote mint with a transfer fee.
/// Only an operator of the program can create one.
fn store_token_badge(svm: &mut LiteSVM, mint: Pubkey) -> Pubkey {
    let badge_address = derive_token_badge(mint);
    let mut badge: TokenBadge = bytemuck::Zeroable::zeroed();
    badge.token_mint = mint;
    let mut data = TokenBadge::DISCRIMINATOR.to_vec();
    data.extend_from_slice(bytemuck::bytes_of(&badge));
    let mut account = svm.get_account(&mint).unwrap();
    account.lamports = svm.minimum_balance_for_rent_exemption(data.len());
    account.data = data;
    account.owner = dynamic_bonding_curve::ID;
    svm.set_account(badge_address, account).unwrap();
    badge_address
}

/// A fee that does not change over time.
pub fn fixed_fee(cliff_fee_numerator: u64) -> types::BaseFeeParameters {
    types::BaseFeeParameters {
        cliff_fee_numerator,
        first_factor: 0,
        second_factor: 0,
        third_factor: 0,
        base_fee_mode: BaseFeeMode::FeeSchedulerLinear.into(),
    }
}

/// From 50% down over ten periods of 30 slots or seconds.
pub fn fee_scheduler(
    base_fee_mode: BaseFeeMode,
    reduction_factor: u64,
) -> types::BaseFeeParameters {
    types::BaseFeeParameters {
        cliff_fee_numerator: 50 * ONE_PERCENT,
        first_factor: 10,
        second_factor: 30,
        third_factor: reduction_factor,
        base_fee_mode: base_fee_mode.into(),
    }
}

/// A curve of five segments from a price of 1, which reaches the migration
/// threshold in its third one.
pub fn config_parameters(
    collect_fee_mode: CollectFeeMode,
    base_fee: types::BaseFeeParameters,
) -> types::ConfigParameters {
    let no_vesting = types::LiquidityVestingInfoParams {
        vesting_percentage: 0,
        bps_per_period: 0,
        number_of_periods: 0,
        cliff_duration_from_migration_time: 0,
        frequency: 0,
    };
    let curve = [(11, 2), (13, 1), (16, 3), (20, 1), (30, 2)]
        .into_iter()
        .map(
            |(price, liquidity)| types::LiquidityDistributionParameters {
                sqrt_price: SQRT_PRICE_ONE / 10 * price,
                liquidity: u128::from(liquidity * MIGRATION_QUOTE_THRESHOLD) << 64,
            },
        )
        .collect();

    types::ConfigParameters {
        pool_fees: types::PoolFeeParameters {
            base_fee,
            dynamic_fee: None,
        },
        collect_fee_mode: collect_fee_mode.into(),
        migration_option: 1,
        activation_type: ActivationType::Timestamp.into(),
        token_type: 0,
        token_decimal: 6,
        partner_liquidity_percentage: 0,
        partner_permanent_locked_liquidity_percentage: 50,
        creator_liquidity_percentage: 0,
        creator_permanent_locked_liquidity_percentage: 50,
        migration_quote_threshold: MIGRATION_QUOTE_THRESHOLD,
        sqrt_start_price: SQRT_PRICE_ONE,
        locked_vesting: types::LockedVestingParams {
            amount_per_period: 0,
            cliff_duration_from_migration_time: 0,
            frequency: 0,
            number_of_period: 0,
            cliff_unlock_amount: 0,
        },
        // Customizable, which a transfer fee requires.
        migration_fee_option: 6,
        token_supply: None,
        creator_trading_fee_percentage: 50,
        token_update_authority: 1,
        migration_fee: types::MigrationFee {
            fee_percentage: 0,
            creator_fee_percentage: 0,
        },
        migrated_pool_fee: types::MigratedPoolFee {
            // Compounding, which a transfer fee requires.
            collect_fee_mode: 2,
            dynamic_fee: 0,
            pool_fee_bps: 100,
        },
        pool_creation_fee: 0,
        partner_liquidity_vesting_info: no_vesting,
        creator_liquidity_vesting_info: no_vesting,
        migrated_pool_base_fee_mode: 0,
        migrated_pool_market_cap_fee_scheduler_params:
            types::MigratedPoolMarketCapFeeSchedulerParams {
                number_of_period: 0,
                sqrt_price_step_bps: 0,
                scheduler_expiration_duration: 0,
                reduction_factor: 0,
            },
        enable_first_swap_with_min_fee: false,
        compounding_fee_bps: 5_000,
        padding: [0; 2],
        curve,
    }
}

/// A config and the accounts of a pool that is not created yet.
pub fn create_config(
    base: BaseToken,
    quote: QuoteToken,
    mut config_parameters: types::ConfigParameters,
) -> Market {
    let mut svm = LiteSVM::new();
    let fixtures = concat!(env!("CARGO_MANIFEST_DIR"), "/../tests/fixtures");
    let program_so = program_so_path();
    svm.add_program_from_file(dynamic_bonding_curve::ID, &program_so)
        .unwrap_or_else(|err| panic!("cannot load {program_so} (DBC 0.2.2): {err}"));
    for (program, file) in [
        (METADATA_PROGRAM_ID, "metaplex.so"),
        (HOOK_PROGRAM_ID, "transfer_hook_counter.so"),
    ] {
        svm.add_program_from_file(program, format!("{fixtures}/{file}"))
            .unwrap();
    }

    // LiteSVM's clock starts at unix_timestamp 0; a real cluster never runs
    // there and the dynamic-fee reference update assumes elapsed time since
    // the epoch exceeds the filter period.
    let mut clock: Clock = svm.get_sysvar();
    clock.unix_timestamp = 1_755_000_000;
    svm.set_sysvar(&clock);

    let payer = funded_keypair(&mut svm);
    let swapper = funded_keypair(&mut svm);
    let (quote_mint, quote_program) = create_quote_mint(&mut svm, &payer, quote);
    let token_badge =
        (quote == QuoteToken::TransferFee).then(|| store_token_badge(&mut svm, quote_mint));

    for owner in [payer.pubkey(), swapper.pubkey()] {
        let create = create_associated_token_account_idempotent(
            &payer.pubkey(),
            &owner,
            &quote_mint,
            &quote_program,
        );
        let ata = get_associated_token_address_with_program_id(&owner, &quote_mint, &quote_program);
        let mint = mint_to(
            &quote_program,
            &quote_mint,
            &ata,
            &payer.pubkey(),
            &[],
            SWAPPER_QUOTE,
        )
        .unwrap();
        send(&mut svm, &[create, mint], &payer, &[&payer]);
    }

    config_parameters.token_type = u8::from(base != BaseToken::Spl);
    // A transfer fee on either mint requires a constant supply.
    if base == BaseToken::TransferFee || quote == QuoteToken::TransferFee {
        config_parameters.token_supply = Some(types::TokenSupplyParams {
            pre_migration_token_supply: TOKEN_SUPPLY,
            post_migration_token_supply: TOKEN_SUPPLY,
        });
    }
    let transfer_fee_parameters =
        (base == BaseToken::TransferFee).then_some(types::TransferFeeParameters {
            transfer_fee_basis_points: 100,
            withheld_authority: 0,
            migrated_transfer_fee_authority_option: 0,
        });

    let config = Keypair::new();
    let mut create_config = if base == BaseToken::TransferHook {
        Instruction {
            program_id: dynamic_bonding_curve::ID,
            accounts: accounts::CreateConfigWithTransferHook {
                config: config.pubkey(),
                fee_claimer: payer.pubkey(),
                leftover_receiver: payer.pubkey(),
                quote_mint,
                transfer_hook_program: HOOK_PROGRAM_ID,
                payer: payer.pubkey(),
                system_program: system_program::ID,
                event_authority: derive_event_authority(),
                program: dynamic_bonding_curve::ID,
            }
            .to_account_metas(None),
            data: args::CreateConfigWithTransferHook { config_parameters }.data(),
        }
    } else {
        Instruction {
            program_id: dynamic_bonding_curve::ID,
            accounts: accounts::CreateConfig2 {
                config: config.pubkey(),
                fee_claimer: payer.pubkey(),
                leftover_receiver: payer.pubkey(),
                quote_mint,
                payer: payer.pubkey(),
                system_program: system_program::ID,
                event_authority: derive_event_authority(),
                program: dynamic_bonding_curve::ID,
            }
            .to_account_metas(None),
            data: args::CreateConfig2 {
                config_parameters,
                transfer_fee_parameters,
            }
            .data(),
        }
    };
    create_config
        .accounts
        .extend(token_badge.map(|badge| AccountMeta::new_readonly(badge, false)));
    send(&mut svm, &[create_config], &payer, &[&payer, &config]);

    let base_mint = Keypair::new();
    let pool = derive_pool(config.pubkey(), base_mint.pubkey(), quote_mint);
    Market {
        svm,
        payer,
        swapper,
        config: config.pubkey(),
        pool,
        base,
        base_program: match base {
            BaseToken::Spl => litesvm_token::TOKEN_ID,
            _ => spl_token_2022::ID,
        },
        base_mint,
        quote_mint,
        quote_program,
        token_badge,
        eligible_for_first_swap_with_min_fee: false,
        pass_instructions_sysvar: false,
    }
}

/// A created pool of the base token, with a swapper who holds only quote.
pub fn create_market(
    base: BaseToken,
    quote: QuoteToken,
    config_parameters: types::ConfigParameters,
) -> Market {
    let mut market = create_config(base, quote, config_parameters);
    let ixs = market.initialize_pool_instructions();
    let base_mint = market.base_mint.insecure_clone();
    let payer = market.payer.insecure_clone();
    send(&mut market.svm, &ixs, &payer, &[&payer, &base_mint]);
    if base == BaseToken::TransferHook {
        let initialize_hook = market.initialize_hook_instruction();
        send(&mut market.svm, &[initialize_hook], &payer, &[&payer]);
    }
    market
}

impl Market {
    /// Creates the pool and the token accounts that hold its base token.
    fn initialize_pool_instructions(&self) -> Vec<Instruction> {
        let base_mint = self.base_mint.pubkey();
        let base_vault = derive_token_vault(base_mint, self.pool);
        let quote_vault = derive_token_vault(self.quote_mint, self.pool);
        let payer = self.payer.pubkey();
        let params = types::InitializePoolParameters {
            name: "Token".to_string(),
            symbol: "TKN".to_string(),
            uri: "https://example.com/token.json".to_string(),
        };

        let (accounts, data) = match self.base {
            BaseToken::Spl => (
                accounts::InitializeVirtualPoolWithSplToken {
                    config: self.config,
                    pool_authority: pool_authority::ID,
                    creator: payer,
                    base_mint,
                    quote_mint: self.quote_mint,
                    pool: self.pool,
                    base_vault,
                    quote_vault,
                    mint_metadata: derive_mint_metadata(base_mint),
                    metadata_program: METADATA_PROGRAM_ID,
                    payer,
                    token_quote_program: self.quote_program,
                    token_program: self.base_program,
                    system_program: system_program::ID,
                    event_authority: derive_event_authority(),
                    program: dynamic_bonding_curve::ID,
                }
                .to_account_metas(None),
                args::InitializeVirtualPoolWithSplToken { params }.data(),
            ),
            BaseToken::Token2022 | BaseToken::TransferFee => (
                accounts::InitializeVirtualPoolWithToken2022 {
                    config: self.config,
                    pool_authority: pool_authority::ID,
                    creator: payer,
                    base_mint,
                    quote_mint: self.quote_mint,
                    pool: self.pool,
                    base_vault,
                    quote_vault,
                    payer,
                    token_quote_program: self.quote_program,
                    token_program: self.base_program,
                    system_program: system_program::ID,
                    event_authority: derive_event_authority(),
                    program: dynamic_bonding_curve::ID,
                }
                .to_account_metas(None),
                args::InitializeVirtualPoolWithToken2022 { params }.data(),
            ),
            BaseToken::TransferHook => (
                accounts::InitializeVirtualPoolWithToken2022TransferHook {
                    config: self.config,
                    pool_authority: pool_authority::ID,
                    creator: payer,
                    base_mint,
                    quote_mint: self.quote_mint,
                    pool: self.pool,
                    base_vault,
                    quote_vault,
                    transfer_hook_program: HOOK_PROGRAM_ID,
                    payer,
                    token_quote_program: self.quote_program,
                    token_program: self.base_program,
                    system_program: system_program::ID,
                    event_authority: derive_event_authority(),
                    program: dynamic_bonding_curve::ID,
                }
                .to_account_metas(None),
                args::InitializeVirtualPoolWithToken2022TransferHook { params }.data(),
            ),
        };
        let mut initialize = Instruction {
            program_id: dynamic_bonding_curve::ID,
            accounts,
            data,
        };
        initialize.accounts.extend(
            self.token_badge
                .map(|badge| AccountMeta::new_readonly(badge, false)),
        );

        let mut ixs = vec![initialize];
        ixs.extend([payer, self.swapper.pubkey()].map(|owner| {
            create_associated_token_account_idempotent(
                &payer,
                &owner,
                &base_mint,
                &self.base_program,
            )
        }));
        ixs
    }

    fn hook_extra_account_metas(&self) -> (Pubkey, Pubkey) {
        let mint = self.base_mint.pubkey();
        let derive =
            |seed: &[u8]| Pubkey::find_program_address(&[seed, mint.as_ref()], &HOOK_PROGRAM_ID).0;
        (derive(b"extra-account-metas"), derive(b"counter"))
    }

    fn initialize_hook_instruction(&self) -> Instruction {
        let (extra_account_metas, counter) = self.hook_extra_account_metas();
        Instruction {
            program_id: HOOK_PROGRAM_ID,
            accounts: vec![
                AccountMeta::new(self.payer.pubkey(), true),
                AccountMeta::new(extra_account_metas, false),
                AccountMeta::new_readonly(self.base_mint.pubkey(), false),
                AccountMeta::new(counter, false),
                AccountMeta::new_readonly(spl_token_2022::ID, false),
                AccountMeta::new_readonly(anchor_spl::associated_token::ID, false),
                AccountMeta::new_readonly(system_program::ID, false),
            ],
            // initialize_extra_account_meta_list
            data: vec![92, 197, 174, 197, 41, 124, 19, 3],
        }
    }

    pub fn load_config(&self) -> PoolConfig {
        let data = self.svm.get_account(&self.config).unwrap().data;
        if self.base == BaseToken::TransferHook {
            ConfigWithTransferHook::try_deserialize(&mut data.as_slice())
                .unwrap()
                .config
        } else {
            PoolConfig::try_deserialize(&mut data.as_slice()).unwrap()
        }
    }

    /// The pool, or the state it starts with when it is not created yet.
    pub fn load_pool(&self) -> PoolState {
        let Some(account) = self.svm.get_account(&self.pool) else {
            let config = self.load_config();
            let mut state: PoolState = bytemuck::Zeroable::zeroed();
            state.sqrt_price = config.sqrt_start_price;
            state.activation_point =
                get_current_point(config.activation_type, &self.svm.get_sysvar()).unwrap();
            return state;
        };
        if self.base == BaseToken::TransferHook {
            TransferHookPool::try_deserialize(&mut account.data.as_slice())
                .unwrap()
                .pool_state
        } else {
            VirtualPool::try_deserialize(&mut account.data.as_slice())
                .unwrap()
                .pool_state
        }
    }

    /// Overwrites the config, for fee modes the program can no longer create.
    pub fn store_config(&mut self, config: &PoolConfig) {
        let mut account = self.svm.get_account(&self.config).unwrap();
        let start = PoolConfig::DISCRIMINATOR.len();
        let bytes = bytemuck::bytes_of(config);
        account.data[start..start + bytes.len()].copy_from_slice(bytes);
        self.svm.set_account(self.config, account).unwrap();
    }

    fn mint_data(&self, mint: &Pubkey) -> Vec<u8> {
        match self.svm.get_account(mint) {
            Some(account) => account.data,
            // The base mint before the pool exists: a mint without extensions.
            None => {
                let mut data = self.svm.get_account(&self.quote_mint).unwrap().data;
                data.truncate(MintState::LEN);
                data
            }
        }
    }

    pub fn quote(&self, swap: Swap) -> Result<QuoteResult, anchor_lang::error::Error> {
        let base = self.mint_data(&self.base_mint.pubkey());
        let quote = self.mint_data(&self.quote_mint);
        let (input_mint_data, output_mint_data) = if swap.sell {
            (&base, &quote)
        } else {
            (&quote, &base)
        };
        let pool = &self.load_pool();
        let config = &self.load_config();
        let clock = &self.svm.get_sysvar();
        let eligible_for_first_swap_with_min_fee = self.eligible_for_first_swap_with_min_fee;

        let exact_in = QuoteExactInParams {
            pool,
            config,
            input_amount: swap.amount,
            swap_base_for_quote: swap.sell,
            has_referral: swap.referral,
            eligible_for_first_swap_with_min_fee,
            clock,
            input_mint_data,
            output_mint_data,
        };
        match swap.mode {
            SwapMode::ExactIn => quote_exact_in(exact_in),
            SwapMode::PartialFill => quote_partial_fill(exact_in),
            SwapMode::ExactOut => quote_exact_out(QuoteExactOutParams {
                pool,
                config,
                output_amount: swap.amount,
                swap_base_for_quote: swap.sell,
                has_referral: swap.referral,
                eligible_for_first_swap_with_min_fee,
                clock,
                input_mint_data,
                output_mint_data,
            }),
        }
    }

    pub fn swapper_token_account(&self, base: bool) -> Pubkey {
        self.token_account(&self.swapper.pubkey(), base)
    }

    fn token_account(&self, owner: &Pubkey, base: bool) -> Pubkey {
        let (mint, program) = if base {
            (self.base_mint.pubkey(), self.base_program)
        } else {
            (self.quote_mint, self.quote_program)
        };
        get_associated_token_address_with_program_id(owner, &mint, &program)
    }

    pub fn token_amount(&self, address: &Pubkey) -> u64 {
        self.svm.get_account(address).map_or(0, |account| {
            u64::from_le_bytes(account.data[64..72].try_into().unwrap())
        })
    }

    pub fn set_token_amount(&mut self, address: Pubkey, amount: u64) {
        let mut account = self.svm.get_account(&address).unwrap();
        account.data[64..72].copy_from_slice(&amount.to_le_bytes());
        self.svm.set_account(address, account).unwrap();
    }

    fn swap_instruction(&self, swap: Swap) -> Instruction {
        let base_mint = self.base_mint.pubkey();
        let referral = swap.referral.then(|| {
            let collect_fee_mode = self.load_config().get_collect_fee_mode().unwrap();
            let trade_direction = if swap.sell {
                TradeDirection::BaseToQuote
            } else {
                TradeDirection::QuoteToBase
            };
            let fee_mode = FeeMode::get_fee_mode(collect_fee_mode, trade_direction, true);
            self.token_account(&self.payer.pubkey(), fee_mode.fees_on_base_token)
        });
        let params = types::SwapParameters2 {
            amount_0: swap.amount,
            amount_1: match swap.mode {
                SwapMode::ExactOut => u64::MAX,
                _ => 0,
            },
            swap_mode: swap.mode.into(),
        };
        let accounts = accounts::Swap2 {
            pool_authority: pool_authority::ID,
            config: self.config,
            pool: self.pool,
            input_token_account: self.swapper_token_account(swap.sell),
            output_token_account: self.swapper_token_account(!swap.sell),
            base_vault: derive_token_vault(base_mint, self.pool),
            quote_vault: derive_token_vault(self.quote_mint, self.pool),
            base_mint,
            quote_mint: self.quote_mint,
            payer: self.swapper.pubkey(),
            token_base_program: self.base_program,
            token_quote_program: self.quote_program,
            referral_token_account: referral,
            event_authority: derive_event_authority(),
            program: dynamic_bonding_curve::ID,
        }
        .to_account_metas(None);
        let sysvar = (self.pass_instructions_sysvar || self.eligible_for_first_swap_with_min_fee)
            .then(|| AccountMeta::new_readonly(INSTRUCTIONS_SYSVAR_ID, false));

        if self.base != BaseToken::TransferHook {
            let mut instruction = Instruction {
                program_id: dynamic_bonding_curve::ID,
                accounts,
                data: args::Swap2 { params }.data(),
            };
            instruction.accounts.extend(sysvar);
            return instruction;
        }

        let (extra_account_metas, counter) = self.hook_extra_account_metas();
        let hook_accounts = [
            AccountMeta::new_readonly(extra_account_metas, false),
            AccountMeta::new(counter, false),
            AccountMeta::new_readonly(HOOK_PROGRAM_ID, false),
        ];
        // `swap2_with_transfer_hook` has the accounts of `swap2`, with a writable base mint.
        let mut accounts = accounts;
        accounts
            .iter_mut()
            .filter(|account| account.pubkey == base_mint)
            .for_each(|account| account.is_writable = true);
        accounts.extend(sysvar);
        let slice = |accounts_type| types::RemainingAccountsSlice {
            accounts_type,
            length: hook_accounts.len() as u8,
        };
        let mut slices = vec![slice(types::AccountsType::TransferHookBase)];
        accounts.extend_from_slice(&hook_accounts);
        if swap.referral {
            slices.push(slice(types::AccountsType::TransferHookBaseReferral));
            accounts.extend_from_slice(&hook_accounts);
        }
        Instruction {
            program_id: dynamic_bonding_curve::ID,
            accounts,
            data: args::Swap2WithTransferHook {
                params,
                transfer_hook_accounts_info: types::TransferHookAccountsInfo { slices },
            }
            .data(),
        }
    }

    fn try_swap(
        &mut self,
        swap: Swap,
    ) -> Result<TransactionMetadata, Box<FailedTransactionMetadata>> {
        let instruction = self.swap_instruction(swap);
        try_send(
            &mut self.svm,
            &[instruction],
            &self.swapper,
            &[&self.swapper],
        )
    }

    fn swap_event(&self, meta: &TransactionMetadata) -> SwapEvent {
        if self.base == BaseToken::TransferHook {
            let swap: events::EvtSwap2WithTransferHook = emitted_event(meta).unwrap();
            let amounts: events::EvtSwap3WithTransferHook = emitted_event(meta).unwrap();
            SwapEvent {
                swap_result: swap.swap_result,
                included_transfer_fee_amount_in: amounts.included_transfer_fee_amount_in,
                included_transfer_fee_amount_out: amounts.included_transfer_fee_amount_out,
                excluded_transfer_fee_amount_out: amounts.excluded_transfer_fee_amount_out,
            }
        } else {
            let swap: events::EvtSwap2 = emitted_event(meta).expect("swap emits EvtSwap2");
            let amounts: events::EvtSwap3 = emitted_event(meta).expect("swap emits EvtSwap3");
            SwapEvent {
                swap_result: swap.swap_result,
                included_transfer_fee_amount_in: amounts.included_transfer_fee_amount_in,
                included_transfer_fee_amount_out: amounts.included_transfer_fee_amount_out,
                excluded_transfer_fee_amount_out: amounts.excluded_transfer_fee_amount_out,
            }
        }
    }

    /// The swapper's, the vaults' and the referral's base and quote amounts.
    fn balances(&self) -> [i128; 6] {
        let vault = |mint| self.token_amount(&derive_token_vault(mint, self.pool));
        [
            self.token_amount(&self.swapper_token_account(true)),
            self.token_amount(&self.swapper_token_account(false)),
            vault(self.base_mint.pubkey()),
            vault(self.quote_mint),
            self.token_amount(&self.token_account(&self.payer.pubkey(), true)),
            self.token_amount(&self.token_account(&self.payer.pubkey(), false)),
        ]
        .map(i128::from)
    }

    pub fn assert_quote_matches_execution(&mut self, swap: Swap) -> QuoteResult {
        let quote = self.quote(swap).unwrap();
        let before = self.balances();
        let meta = expect_sent(self.try_swap(swap));
        self.assert_matches(swap, quote, before, &meta);
        quote
    }

    /// As `assert_quote_matches_execution`, for the swap sent in the
    /// transaction that creates the pool.
    pub fn assert_quote_matches_first_swap(&mut self, swap: Swap) -> QuoteResult {
        let quote = self.quote(swap).unwrap();
        let mut before = self.balances();
        let mut ixs = self.initialize_pool_instructions();
        ixs.push(self.swap_instruction(swap));
        let meta = expect_sent(try_send(
            &mut self.svm,
            &ixs,
            &self.payer,
            &[&self.payer, &self.swapper, &self.base_mint],
        ));
        // The base vault starts with the supply that creating the pool mints.
        let base_mint = self.svm.get_account(&self.base_mint.pubkey()).unwrap();
        before[2] = i128::from(u64::from_le_bytes(
            base_mint.data[36..44].try_into().unwrap(),
        ));
        self.assert_matches(swap, quote, before, &meta);
        quote
    }

    fn assert_matches(
        &self,
        swap: Swap,
        quote: QuoteResult,
        before: [i128; 6],
        meta: &TransactionMetadata,
    ) {
        let event = self.swap_event(meta);
        let context = format!(
            "{:?}, sell {}, referral {}, amount {}",
            swap.mode, swap.sell, swap.referral, swap.amount
        );
        assert_eq!(
            format!("{:#?}", quote.swap_result),
            format!("{:#?}", event.swap_result),
            "{context}"
        );
        assert_eq!(
            (
                quote.included_transfer_fee_amount_in,
                quote.included_transfer_fee_amount_out,
                quote.excluded_transfer_fee_amount_out,
            ),
            (
                event.included_transfer_fee_amount_in,
                event.included_transfer_fee_amount_out,
                event.excluded_transfer_fee_amount_out,
            ),
            "{context}"
        );

        let collect_fee_mode = self.load_config().get_collect_fee_mode().unwrap();
        let trade_direction = if swap.sell {
            TradeDirection::BaseToQuote
        } else {
            TradeDirection::QuoteToBase
        };
        let fee_mode = FeeMode::get_fee_mode(collect_fee_mode, trade_direction, swap.referral);
        let result = quote.swap_result;
        assert_eq!(result.referral_fee > 0, swap.referral, "{context}");

        // Indexes of `balances`: base first, then quote.
        let (input, output) = if swap.sell { (0, 1) } else { (1, 0) };
        let fee_token = usize::from(!fee_mode.fees_on_base_token);
        let mut expected = [0i128; 6];
        expected[input] -= i128::from(quote.included_transfer_fee_amount_in);
        expected[output] += i128::from(quote.excluded_transfer_fee_amount_out);
        expected[2 + input] += i128::from(result.included_fee_input_amount);
        expected[2 + output] -= i128::from(result.output_amount);
        expected[2 + fee_token] -= i128::from(result.referral_fee);
        if result.referral_fee > 0 {
            let mint = if fee_mode.fees_on_base_token {
                self.base_mint.pubkey()
            } else {
                self.quote_mint
            };
            expected[4 + fee_token] += i128::from(
                calculate_transfer_fee_excluded_amount(
                    &self.mint_data(&mint),
                    self.svm.get_sysvar::<Clock>().epoch,
                    result.referral_fee,
                )
                .unwrap()
                .amount,
            );
        }
        let after = self.balances();
        let changes: [i128; 6] = std::array::from_fn(|i| after[i] - before[i]);
        assert_eq!(changes, expected, "{context}");

        assert_eq!(
            self.load_pool().sqrt_price,
            result.next_sqrt_price,
            "{context}"
        );
    }

    /// The quote and the swap both fail with `error`.
    pub fn assert_both_fail(&mut self, swap: Swap, error: PoolError) {
        let quote_error = self.quote(swap).unwrap_err();
        assert_eq!(quote_error, error.into());
        let anchor_lang::error::Error::AnchorError(quote_error) = quote_error else {
            panic!("expected a program error");
        };
        let logs = self
            .try_swap(swap)
            .expect_err("swap was expected to fail")
            .meta
            .logs;
        assert!(
            logs.iter().any(|log| log.contains(&quote_error.error_name)),
            "expected {}, got {logs:#?}",
            quote_error.error_name
        );
    }
}

pub fn advance_clock(svm: &mut LiteSVM, seconds: u64) {
    let mut clock: Clock = svm.get_sysvar();
    clock.unix_timestamp += seconds as i64;
    clock.slot += seconds;
    svm.set_sysvar(&clock);
}

pub const COLLECT_FEE_MODES: [CollectFeeMode; 2] =
    [CollectFeeMode::QuoteToken, CollectFeeMode::OutputToken];
pub const SWAP_MODES: [SwapMode; 3] =
    [SwapMode::ExactIn, SwapMode::PartialFill, SwapMode::ExactOut];

/// Every swap mode in both directions, with and without a referral, at
/// several points of a fee schedule and after its end.
pub fn assert_quotes_match_over_time(market: &mut Market) {
    for seconds in [0, 90, 1, 30, 200, 5_000] {
        advance_clock(&mut market.svm, seconds);
        for mode in SWAP_MODES {
            for referral in [false, true] {
                for swap in [
                    buy(mode, 5_000 * TOKEN + 567),
                    sell(mode, 1_000 * TOKEN + 891),
                ] {
                    market.assert_quote_matches_execution(Swap { referral, ..swap });
                }
            }
        }
    }
}
