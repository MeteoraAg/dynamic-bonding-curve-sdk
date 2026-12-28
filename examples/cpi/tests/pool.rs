mod common;

use anchor_lang::prelude::*;
use anchor_spl::{token::spl_token, token_2022::spl_token_2022};
use common::*;
use cpi_example::{
    accounts,
    dynamic_bonding_curve::{
        self,
        accounts::{PartnerMetadata, PoolConfig, VirtualPoolMetadata},
        types::{CreatePartnerMetadataParameters, CreateVirtualPoolMetadataParameters},
    },
    instruction,
};
use solana_keypair::Keypair;
use solana_signer::Signer;

#[test]
fn partner_creates_its_metadata_and_config() {
    let mut market = Market::new();
    let partner = market.funded_wallet(0);
    let partner_metadata = dbc_pda(&[b"partner_metadata", partner.pubkey().as_ref()]);

    let create_metadata = build(
        accounts::CreatePartnerMetadata {
            partner_metadata,
            payer: partner.pubkey(),
            fee_claimer: partner.pubkey(),
            system_program: System::id(),
            dbc_event_authority: event_authority(),
            dbc_program: dynamic_bonding_curve::ID,
        },
        instruction::CreatePartnerMetadata {
            metadata: CreatePartnerMetadataParameters {
                padding: [0; 96],
                name: "Partner".to_string(),
                website: "https://example.com".to_string(),
                logo: "https://example.com/logo.png".to_string(),
            },
        },
    );
    market.ok(create_metadata, &[&partner]);
    let config = market.create_config(&partner, config_parameters());

    let metadata: PartnerMetadata = market.state(&partner_metadata);
    assert_eq!(metadata.fee_claimer, partner.pubkey());
    assert_eq!(metadata.name, "Partner");
    let config: PoolConfig = market.state(&config);
    assert_eq!(config.fee_claimer, partner.pubkey());
    assert_eq!(config.leftover_receiver, partner.pubkey());
    assert_eq!(config.quote_mint, market.quote.mint);
}

#[test]
fn creator_launches_an_spl_token_describes_it_and_hands_it_over() {
    let Launch {
        mut market,
        creator,
        pool,
        ..
    } = Launch::new(config_parameters());

    let state = market.pool_state(&pool);
    assert_eq!(state.creator, creator.pubkey());
    assert_eq!(state.base_mint, pool.base.mint);
    let mint: spl_token::state::Mint = market.mint(&pool.base.mint);
    assert_eq!(mint.supply, TOKEN_SUPPLY);
    assert!(market
        .svm
        .get_account(&metadata_address(&pool.base.mint))
        .is_some());

    let virtual_pool_metadata = dbc_pda(&[b"virtual_pool_metadata", pool.address.as_ref()]);
    let create_metadata = build(
        accounts::CreateVirtualPoolMetadata {
            virtual_pool: pool.address,
            virtual_pool_metadata,
            creator: creator.pubkey(),
            payer: creator.pubkey(),
            system_program: System::id(),
            dbc_event_authority: event_authority(),
            dbc_program: dynamic_bonding_curve::ID,
        },
        instruction::CreateVirtualPoolMetadata {
            metadata: CreateVirtualPoolMetadataParameters {
                padding: [0; 96],
                name: "Example".to_string(),
                website: "https://example.com".to_string(),
                logo: "https://example.com/logo.png".to_string(),
            },
        },
    );
    market.ok(create_metadata, &[&creator]);
    let metadata: VirtualPoolMetadata = market.state(&virtual_pool_metadata);
    assert_eq!(metadata.virtual_pool, pool.address);
    assert_eq!(metadata.name, "Example");

    let new_creator = Keypair::new().pubkey();
    let transfer = build(
        accounts::TransferPoolCreator {
            virtual_pool: pool.address,
            config: pool.config,
            creator: creator.pubkey(),
            new_creator,
            dbc_event_authority: event_authority(),
            dbc_program: dynamic_bonding_curve::ID,
        },
        instruction::TransferPoolCreator {},
    );
    market.ok(transfer, &[&creator]);
    assert_eq!(market.pool_state(&pool).creator, new_creator);
}

#[test]
fn creator_launches_a_token_2022_token() {
    let mut market = Market::new();
    let partner = market.funded_wallet(0);
    let creator = market.funded_wallet(0);
    let mut parameters = config_parameters();
    parameters.token_type = 1;
    let config = market.create_config(&partner, parameters);
    let base_mint = Keypair::new();
    let pool = market.pool(config, base_mint.pubkey(), spl_token_2022::ID);

    let initialize = build(
        accounts::InitializeVirtualPoolWithToken2022 {
            config,
            pool_authority: pool_authority(),
            creator: creator.pubkey(),
            base_mint: pool.base.mint,
            quote_mint: market.quote.mint,
            pool: pool.address,
            base_vault: pool.base_vault,
            quote_vault: pool.quote_vault,
            payer: creator.pubkey(),
            token_quote_program: market.quote.program,
            token_program: spl_token_2022::ID,
            system_program: System::id(),
            dbc_event_authority: event_authority(),
            dbc_program: dynamic_bonding_curve::ID,
        },
        instruction::InitializeVirtualPoolWithToken2022 {
            params: token_parameters(),
        },
    );
    market.ok(initialize, &[&creator, &base_mint]);

    assert_eq!(market.pool_state(&pool).creator, creator.pubkey());
    let mint = market.svm.get_account(&pool.base.mint).unwrap();
    assert_eq!(mint.owner, spl_token_2022::ID);
    assert_eq!(market.amount(&pool.base_vault), TOKEN_SUPPLY);
}
