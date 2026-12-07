import { createHmac } from 'node:crypto'
import { expect, test } from 'vitest'
import { filerJwt } from '../jwt.util'

test('signs an HS256 JWT that expires, as the filer checks it', () => {
  const token = filerJwt('filer-key', 60, Date.UTC(2026, 0, 1))
  const [header, payload, signature] = token.split('.')
  expect(JSON.parse(Buffer.from(header!, 'base64url').toString())).toEqual({ alg: 'HS256', typ: 'JWT' })
  expect(JSON.parse(Buffer.from(payload!, 'base64url').toString())).toEqual({ exp: Date.UTC(2026, 0, 1) / 1000 + 60 })
  expect(signature).toBe(createHmac('sha256', 'filer-key').update(`${header}.${payload}`).digest('base64url'))
})
