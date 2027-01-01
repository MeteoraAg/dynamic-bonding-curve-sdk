// Package dbc is a client for the Meteora Dynamic Bonding Curve program.
//
// A [Client] reads pools and configs, and builds the instructions that launch a
// token, trade it on its curve, claim the fees and migrate the pool to DAMM v2.
// Builders send nothing: each returns the instructions in the order they have to
// run, token accounts and SOL wrapping included, for the caller to sign and send.
//
// Quotes are computed offline from a [Pool] and a [Config] that were read
// earlier. The BuildCurve functions compute the parameters of a new config.
//
// The generated types and single instructions are in package
// dynamicbondingcurve.
package dbc
