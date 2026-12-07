import { expect, test } from 'vitest'
import { contentSecurityPolicy } from '../consts/exposure.const'
import { hit } from '../middlewares/rate-limit.middleware'
import { call } from './fixtures'

test('every response has the security headers, errors too, and HSTS only over HTTPS', async () => {
  for (const res of [await call('GET', '/v1/ping'), await call('GET', '/v1/ping', { token: 'cht_wrong' })]) {
    expect(res.headers.get('x-content-type-options')).toBe('nosniff')
    expect(res.headers.get('x-frame-options')).toBe('DENY')
    expect(res.headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin')
    expect(res.headers.get('content-security-policy')).toContain("frame-ancestors 'none'")
    expect(res.headers.get('strict-transport-security')).toBeNull()
  }
  expect((await call('GET', '/v1/ping', { url: 'https://localhost' })).headers.get('strict-transport-security')).toBe('max-age=31536000')
})

test('the CSP lets the browser connect to the object store origin only, without its path', () => {
  expect(contentSecurityPolicy('https://s3.example.com:9000/some/path')).toContain("connect-src 'self' https://s3.example.com:9000;")
})

test('the rate limit counts per key in one-minute windows', () => {
  const start = 1_000_000
  for (let i = 0; i < 3; i++) expect(hit('test:a', 3, start)).toBeUndefined()
  expect(hit('test:a', 3, start + 1000)).toBe(59)
  expect(hit('test:b', 3, start + 1000)).toBeUndefined()
  expect(hit('test:a', 3, start + 60_000)).toBeUndefined()
})

test('a principal over its limit gets 429 with Retry-After', async () => {
  for (let i = 0; i < 1200; i++) hit('principal:admin', 1200)
  const res = await call('GET', '/v1/ping')
  expect(res.status).toBe(429)
  expect(Number(res.headers.get('retry-after'))).toBeGreaterThan(0)
})
