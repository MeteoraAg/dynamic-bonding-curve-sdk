package dbc

import "errors"

var (
	ErrAccountNotFound       = errors.New("account not found")
	ErrInvalidParameter      = errors.New("invalid parameter")
	ErrCurveComplete         = errors.New("curve is complete")
	ErrInsufficientLiquidity = errors.New("insufficient liquidity")
	ErrMathOverflow          = errors.New("math overflow")
)
