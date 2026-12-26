mod common;

use anchor_lang::{
    error::ErrorCode, prelude::*, solana_program::instruction::Instruction, Discriminator,
    InstructionData,
};
use common::*;
use cpi_example::{
    accounts,
    dynamic_bonding_curve::{self, accounts::VirtualPool, error::DynamicBondingCurveError},
    instruction, TREASURY_SEED,
};
use solana_keypair::Keypair;
use solana_signer::Signer;

struct Treasury {
    address: Pubkey,
    authority: Keypair,
    pool: Pool,
    market: Market,
}

impl Treasury {
    /// A treasury that launched a pool, with empty token accounts for both tokens.
    fn new() -> Self {
        let mut market = Market::new();
        let authority = market.funded_wallet(0);
        let address = treasury_address(&authority.pubkey());

        let base_mint = Keypair::new();
        let pool = market.pool(base_mint.pubkey());
        let create_pool = create_pool(&market, &authority.pubkey(), &pool);
        market.send(create_pool, &[&authority, &base_mint]).unwrap();

        let quote = market.quote;
        for token in [pool.base, quote] {
            market.create_token_account(&address, &token);
        }
        market.create_token_account(&authority.pubkey(), &pool.base);

        Self {
            address,
            authority,
            pool,
            market,
        }
    }

    fn claim(&self, max_base_amount: u64, max_quote_amount: u64) -> Instruction {
        let (base, quote) = (self.pool.base, self.market.quote);
        Instruction {
            program_id: cpi_example::ID,
            accounts: accounts::ClaimCreatorTradingFee {
                authority: self.authority.pubkey(),
                treasury: self.address,
                treasury_base_account: base.account(&self.address),
                treasury_quote_account: quote.account(&self.address),
                pool: self.pool.address,
                pool_authority: pool_authority(),
                base_vault: self.pool.base_vault,
                quote_vault: self.pool.quote_vault,
                base_mint: base.mint,
                quote_mint: quote.mint,
                token_base_program: base.program,
                token_quote_program: quote.program,
                dbc_event_authority: event_authority(),
                dbc_program: dynamic_bonding_curve::ID,
            }
            .to_account_metas(None),
            data: instruction::ClaimCreatorTradingFee {
                max_base_amount,
                max_quote_amount,
            }
            .data(),
        }
    }

    fn withdraw(&self, token: &Token, amount: u64) -> Instruction {
        Instruction {
            program_id: cpi_example::ID,
            accounts: accounts::Withdraw {
                authority: self.authority.pubkey(),
                treasury: self.address,
                treasury_token_account: token.account(&self.address),
                authority_token_account: token.account(&self.authority.pubkey()),
                mint: token.mint,
                token_program: token.program,
            }
            .to_account_metas(None),
            data: instruction::Withdraw { amount }.data(),
        }
    }

    fn send(&mut self, instruction: Instruction) {
        self.market.send(instruction, &[&self.authority]).unwrap();
    }

    /// Buys and sells the base token, so that the pool earns fees in both tokens.
    fn earn_fees(&mut self) {
        let trader = self.market.funded_wallet(100 * TOKENS);
        let (base, quote) = (self.pool.base, self.market.quote);
        self.market.create_token_account(&trader.pubkey(), &base);
        for (input, output, amount_in) in [(quote, base, 100 * TOKENS), (base, quote, 50 * TOKENS)]
        {
            let swap = self.market.swap(
                &self.pool,
                &trader.pubkey(),
                (&input, &output),
                amount_in,
                0,
            );
            self.market.send(swap, &[&trader]).unwrap();
        }
    }

    /// The base and quote fees that the pool owes its creator.
    fn creator_fees(&self) -> [u64; 2] {
        let pool = pool_state(&self.market, &self.pool);
        [
            pool.pool_state.creator_base_fee,
            pool.pool_state.creator_quote_fee,
        ]
    }

    fn balances(&self) -> [u64; 2] {
        [self.pool.base, self.market.quote].map(|token| self.market.balance(&token, &self.address))
    }
}

fn treasury_address(authority: &Pubkey) -> Pubkey {
    Pubkey::find_program_address(&[TREASURY_SEED, authority.as_ref()], &cpi_example::ID).0
}

fn pool_state(market: &Market, pool: &Pool) -> VirtualPool {
    let account = market.svm.get_account(&pool.address).unwrap();
    bytemuck::pod_read_unaligned(&account.data[VirtualPool::DISCRIMINATOR.len()..])
}

fn create_pool(market: &Market, authority: &Pubkey, pool: &Pool) -> Instruction {
    Instruction {
        program_id: cpi_example::ID,
        accounts: accounts::CreatePool {
            authority: *authority,
            treasury: treasury_address(authority),
            config: market.config,
            pool_authority: pool_authority(),
            base_mint: pool.base.mint,
            quote_mint: market.quote.mint,
            pool: pool.address,
            base_vault: pool.base_vault,
            quote_vault: pool.quote_vault,
            mint_metadata: pool.metadata,
            metadata_program: METADATA_PROGRAM,
            token_quote_program: market.quote.program,
            token_program: pool.base.program,
            system_program: System::id(),
            dbc_event_authority: event_authority(),
            dbc_program: dynamic_bonding_curve::ID,
        }
        .to_account_metas(None),
        data: instruction::CreatePool {
            name: "Example".to_string(),
            symbol: "EXAMPLE".to_string(),
            uri: "https://example.com/token.json".to_string(),
        }
        .data(),
    }
}

#[test]
fn earns_and_withdraws_the_creator_fees_of_a_new_pool() {
    let mut treasury = Treasury::new();
    let pool = pool_state(&treasury.market, &treasury.pool);
    assert_eq!(pool.pool_state.creator, treasury.address);
    assert_eq!(pool.pool_state.base_mint, treasury.pool.base.mint);

    treasury.earn_fees();
    let fees = treasury.creator_fees();
    assert!(fees[0] > 0 && fees[1] > 0);
    treasury.send(treasury.claim(fees[0], fees[1]));
    assert_eq!(treasury.balances(), fees);
    assert_eq!(treasury.creator_fees(), [0, 0]);

    let authority = treasury.authority.pubkey();
    for (token, amount) in [treasury.pool.base, treasury.market.quote]
        .into_iter()
        .zip(fees)
    {
        treasury.send(treasury.withdraw(&token, amount));
        assert_eq!(treasury.market.balance(&token, &authority), amount);
    }
    assert_eq!(treasury.balances(), [0, 0]);
}

#[test]
fn claim_takes_no_more_than_the_maximum_amounts() {
    let mut treasury = Treasury::new();
    treasury.earn_fees();
    let fees = treasury.creator_fees();

    treasury.send(treasury.claim(1, 2));

    assert_eq!(treasury.balances(), [1, 2]);
    assert_eq!(treasury.creator_fees(), [fees[0] - 1, fees[1] - 2]);
}

#[test]
fn only_the_authority_can_use_its_treasury() {
    let mut treasury = Treasury::new();
    let intruder = treasury.market.funded_wallet(0);

    let base_mint = Keypair::new();
    let second_pool = treasury.market.pool(base_mint.pubkey());
    let create_pool = create_pool(&treasury.market, &treasury.authority.pubkey(), &second_pool);

    for (mut instruction, co_signer) in [
        (create_pool, Some(&base_mint)),
        (treasury.claim(u64::MAX, u64::MAX), None),
        (treasury.withdraw(&treasury.market.quote, TOKENS), None),
    ] {
        replace_account(
            &mut instruction,
            treasury.authority.pubkey(),
            intruder.pubkey(),
        );
        let signers: Vec<&Keypair> = [Some(&intruder), co_signer].into_iter().flatten().collect();
        let failure = treasury.market.send(instruction, &signers).unwrap_err();
        assert_custom_error(failure, ErrorCode::ConstraintSeeds);
    }
}

#[test]
fn another_treasury_cannot_claim_the_pool_fees() {
    let mut treasury = Treasury::new();
    treasury.earn_fees();
    let intruder = treasury.market.funded_wallet(0);
    let intruder_treasury = treasury_address(&intruder.pubkey());
    let (base, quote) = (treasury.pool.base, treasury.market.quote);

    let mut claim = treasury.claim(u64::MAX, u64::MAX);
    replace_account(&mut claim, treasury.authority.pubkey(), intruder.pubkey());
    replace_account(&mut claim, treasury.address, intruder_treasury);
    for token in [base, quote] {
        treasury
            .market
            .create_token_account(&intruder_treasury, &token);
        replace_account(
            &mut claim,
            token.account(&treasury.address),
            token.account(&intruder_treasury),
        );
    }
    let failure = treasury.market.send(claim, &[&intruder]).unwrap_err();

    assert_custom_error(failure, DynamicBondingCurveError::Unauthorized);
}

#[test]
fn fees_go_only_to_the_treasury() {
    let mut treasury = Treasury::new();
    treasury.earn_fees();
    let other_wallet = treasury.market.funded_wallet(0).pubkey();
    let (base, quote) = (treasury.pool.base, treasury.market.quote);
    treasury.market.create_token_account(&other_wallet, &base);

    for token in [base, quote] {
        let mut claim = treasury.claim(u64::MAX, u64::MAX);
        replace_account(
            &mut claim,
            token.account(&treasury.address),
            token.account(&other_wallet),
        );
        let failure = treasury
            .market
            .send(claim, &[&treasury.authority])
            .unwrap_err();
        assert_custom_error(failure, ErrorCode::ConstraintTokenOwner);
    }
}
