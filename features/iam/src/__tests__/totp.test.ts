import { expect, test } from 'vitest'
import { base32, checkTotp, totpCode } from '../utils/totp.util'

// RFC 6238 appendix B, SHA-1, cut to 6 digits: the secret is ASCII "12345678901234567890".
const secret = base32(Buffer.from('12345678901234567890'))

test('codes match the RFC 6238 test vectors', () => {
  expect(secret).toBe('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ')
  expect(totpCode(secret, 1)).toBe('287082') // T = 59 s
  expect(totpCode(secret, 37037036)).toBe('081804') // T = 1111111109 s
  expect(totpCode(secret, 666666666)).toBe('353130') // T = 20000000000 s
})

test('a code is valid one step either side, and never at or before the last step used', () => {
  const now = 59_000 + 30_000 // step 2
  expect(checkTotp(secret, totpCode(secret, 1), now)).toBe(1)
  expect(checkTotp(secret, totpCode(secret, 1), now, 1)).toBeUndefined()
  expect(checkTotp(secret, totpCode(secret, 5), now)).toBeUndefined()
  expect(checkTotp(secret, '12345', now)).toBeUndefined()
})
