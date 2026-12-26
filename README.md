# Meteora Typescript SDK (Monorepo)

## Overview

This is a monorepo for all of Meteora's Typescript SDKs. It contains the source code for the following SDKs and the documentation to our products.

- [Dynamic Bonding Curve](./packages/dynamic-bonding-curve/README.md)

## Installation

### Dynamic Bonding Curve SDK

```bash
npm install @meteora-ag/dynamic-bonding-curve-sdk
# or
pnpm install @meteora-ag/dynamic-bonding-curve-sdk
# or
yarn add @meteora-ag/dynamic-bonding-curve-sdk
```

## Usage

### Dynamic Bonding Curve SDK

Refer to the [README](./packages/dynamic-bonding-curve/README.md) for more information.

## CPI Example

[`examples/cpi`](./examples/cpi) is an Anchor program that swaps, creates pools and claims creator fees on Dynamic Bonding Curve from its own instructions.

## License

This SDK is released under the [MIT License](./LICENSE).

The on-chain Dynamic Bonding Curve, DAMM, and related programs are licensed separately and are not covered by this MIT license.
