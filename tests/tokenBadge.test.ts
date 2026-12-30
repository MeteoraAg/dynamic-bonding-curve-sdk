import {
    AccountRole,
    generateKeyPairSigner,
    getAddressEncoder,
    getProgramDerivedAddress,
} from '@solana/kit'
import { expect, test, describe } from 'vitest'
import {
    deriveTokenBadgeAddress,
    getTokenBadgeRemainingAccounts,
    DYNAMIC_BONDING_CURVE_PROGRAM_ID,
    NATIVE_MINT,
} from '../src'

describe('token badge helpers', () => {
    test('deriveTokenBadgeAddress matches the token_badge PDA', async () => {
        const [expected] = await getProgramDerivedAddress({
            programAddress: DYNAMIC_BONDING_CURVE_PROGRAM_ID,
            seeds: ['token_badge', getAddressEncoder().encode(NATIVE_MINT)],
        })

        expect(await deriveTokenBadgeAddress(NATIVE_MINT)).toBe(expected)
    })

    test('getTokenBadgeRemainingAccounts is empty when omitted', () => {
        expect(getTokenBadgeRemainingAccounts()).toEqual([])
        expect(getTokenBadgeRemainingAccounts(undefined)).toEqual([])
    })

    test('getTokenBadgeRemainingAccounts returns a read-only remaining account', async () => {
        const tokenBadge = (await generateKeyPairSigner()).address
        expect(getTokenBadgeRemainingAccounts(tokenBadge)).toEqual([
            {
                address: tokenBadge,
                role: AccountRole.READONLY,
            },
        ])
    })
})
