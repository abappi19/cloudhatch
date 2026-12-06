import { verify } from 'node:crypto'
import { expect, test } from 'vitest'
import { managedServicesFeature } from '..'
import { call, drain, execs, fake } from './fixtures'

const { body: registry } = await call('POST', '/managed-services', { name: 'images', engine: 'zot', version: '2', size: 'small', subnetId: 'subnet-1' })
await drain()

const token = (query: string, password?: string) =>
  managedServicesFeature.handle(
    new Request(`http://localhost/v1/registry/token?${query}`, {
      headers: password ? { authorization: `Basic ${Buffer.from(`me:${password}`).toString('base64')}` } : {},
    }),
  )

test('starts Zot with its config and the public key that checks tokens, then checks it without a shell', async () => {
  expect((await call('GET', `/managed-services/${registry.id}`)).body).toMatchObject({ status: 'available', port: 5000 })
  const config = JSON.parse(fake.files.get(`${registry.id}:/etc/zot/config.json`)!)
  expect(config.http.auth.bearer).toEqual({ realm: 'http://localhost/v1/registry/token', service: registry.id, cert: '/etc/zot/token.pem' })
  expect(fake.files.get(`${registry.id}:/etc/zot/token.pem`)).toContain('BEGIN PUBLIC KEY')
  expect(execs.some((e) => e.instance === registry.id && e.script.startsWith('/usr/bin/zot healthcheck'))).toBe(true)
})

test('issues an ES256 token for the scopes the caller may use, which the key in Zot verifies', async () => {
  const res = await token(`service=${registry.id}&scope=repository:web/api:pull,push`, 'test-admin-token')
  expect(res.status).toBe(200)
  const { token: jwt, expires_in } = await res.json()
  expect(expires_in).toBe(300)
  const [header, claims, signature] = jwt.split('.')
  const key = fake.files.get(`${registry.id}:/etc/zot/token.pem`)!
  expect(verify('sha256', Buffer.from(`${header}.${claims}`), { key, dsaEncoding: 'ieee-p1363' }, Buffer.from(signature, 'base64url'))).toBe(true)
  expect(JSON.parse(Buffer.from(claims, 'base64url').toString())).toMatchObject({
    aud: registry.id,
    sub: 'admin',
    access: [{ type: 'repository', name: 'web/api', actions: ['pull', 'push'] }],
  })
})

test('refuses a caller without a valid API token, and a service that is not a registry', async () => {
  expect((await token(`service=${registry.id}`)).status).toBe(401)
  expect((await token(`service=${registry.id}`, 'wrong-token')).status).toBe(401)
  expect((await token('service=ms-none', 'test-admin-token')).status).toBe(404)
})
