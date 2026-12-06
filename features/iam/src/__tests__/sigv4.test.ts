import { afterEach, expect, test, vi } from 'vitest'
import { Sha256 } from '@aws-crypto/sha256-js'
import { SignatureV4 } from '@smithy/signature-v4'
import { eq } from 'drizzle-orm'
import { db } from '@cloudhatch/db'
import { accessKeys } from '../db/iam.schema'
import { accessKeySecret } from '../index'
import { parseSigV4, sigV4Signature } from '../utils/sigv4.util'
import { app, call, signedIn } from './fixtures'

afterEach(() => vi.useRealTimers())

test('the signature matches the AWS SigV4 test suite (get-vanilla)', () => {
  const auth = parseSigV4(
    'AWS4-HMAC-SHA256 Credential=AKIDEXAMPLE/20150830/us-east-1/service/aws4_request, SignedHeaders=host;x-amz-date, Signature=5fa00fa31553b73ebf1942676e86291e8372ff2a2260956d9b8aae1d763fbf31',
  )!
  const headers: Record<string, string> = { host: 'example.amazonaws.com', 'x-amz-date': '20150830T123600Z' }
  const request = {
    method: 'GET',
    path: '/',
    query: '',
    header: (n: string) => headers[n],
    payloadHash: new Bun.CryptoHasher('sha256').update('').digest('hex'),
    amzDate: '20150830T123600Z',
  }
  expect(sigV4Signature(request, auth, 'wJalrXUtnFEMI/K7MDENG+bPxRfiCYEXAMPLEKEY')).toBe(auth.signature)
})

// Signs a request with the AWS SDK's own signer, as a stock SDK or CLI with an endpoint override would.
const signed = async (key: { id: string; secret: string }, method: string, path: string, opts: { query?: Record<string, string>; body?: string } = {}) => {
  const signer = new SignatureV4({ credentials: { accessKeyId: key.id, secretAccessKey: key.secret }, region: 'local', service: 'cloudhatch', sha256: Sha256 })
  const headers: Record<string, string> = { host: 'localhost' }
  if (opts.body) headers['content-type'] = 'application/json'
  const req = await signer.sign({ method, protocol: 'http:', hostname: 'localhost', path, query: opts.query ?? {}, headers, body: opts.body })
  const qs = new URLSearchParams(opts.query).toString()
  return new Request(`http://localhost${path}${qs ? `?${qs}` : ''}`, { method, headers: req.headers, body: opts.body })
}

const newKey = async () => {
  const { user, cookie } = await signedIn()
  const made = await call('POST', '/v1/iam/access-keys', { token: null, cookie, body: { name: 'sdk' } })
  return { user, cookie, key: { id: made.body.id as string, secret: made.body.secret as string } }
}

test('an access key signed by the AWS SDK signer signs in, and its secret is sealed at rest', async () => {
  const { user, key, cookie } = await newKey()
  expect(key.id).toMatch(/^CHAK[A-Z2-7]{16}$/)
  const res = await app.handle(await signed(key, 'GET', '/v1/iam/me', { query: { b: '2', a: 'x y' } }))
  expect(res.status).toBe(200)
  expect((await res.json()).principal).toMatchObject({ id: user.id, via: 'key', credentialId: key.id })
  const post = await app.handle(await signed(key, 'POST', '/v1/iam/tokens', { body: JSON.stringify({ name: 'from-sdk' }) }))
  expect(post.status).toBe(201)

  const [row] = await db.select().from(accessKeys).where(eq(accessKeys.id, key.id))
  expect(row!.secret).not.toContain(key.secret)
  expect(await accessKeySecret(key.id)).toBe(key.secret)
  expect(await accessKeySecret('CHAKNOPE')).toBeUndefined()
  expect(JSON.stringify((await call('GET', '/v1/iam/access-keys', { token: null, cookie })).body)).not.toContain(key.secret)
})

test('a wrong secret, a changed body, an old signature or a replay is refused', async () => {
  const { key, cookie } = await newKey()
  expect((await app.handle(await signed({ ...key, secret: 'x'.repeat(40) }, 'GET', '/v1/iam/me'))).status).toBe(401)

  const tampered = await signed(key, 'POST', '/v1/iam/tokens', { body: JSON.stringify({ name: 'a' }) })
  expect((await app.handle(new Request(tampered.url, { method: 'POST', headers: tampered.headers, body: JSON.stringify({ name: 'b' }) }))).status).toBe(401)

  const replayed = await signed(key, 'GET', '/v1/iam/me')
  expect((await app.handle(replayed.clone())).status).toBe(200)
  expect((await app.handle(replayed)).status).toBe(401)

  const old = await signed(key, 'GET', '/v1/iam/me', { query: { n: '1' } })
  vi.setSystemTime(Date.now() + 16 * 60 * 1000)
  expect((await app.handle(old)).status).toBe(401)
  vi.useRealTimers()

  expect((await call('DELETE', `/v1/iam/access-keys/${key.id}`, { token: null, cookie })).status).toBe(200)
  expect((await app.handle(await signed(key, 'GET', '/v1/iam/me', { query: { n: '2' } }))).status).toBe(401)
})
