import { verify } from 'node:crypto'
import { expect, test } from 'vitest'
import { createAccessKey, createUser } from '@cloudhatch/feature-iam'
import { managedServicesFeature, registryHaproxy } from '..'
import { call, drain, edge, execs, fake, serviceBuckets } from './fixtures'

const made = await call('POST', '/managed-services', { name: 'images', engine: 'zot', version: '2', size: 'small', subnetId: 'subnet-1' })
const registry = made.body
await drain()

test('a container registry is refused for now, clearly', () => {
  expect(made).toMatchObject({ status: 400, body: 'Container registries are not available yet.' })
})

const token = (query: string, password?: string) =>
  managedServicesFeature.handle(
    new Request(`http://localhost/v1/registry/token?${query}`, {
      headers: password ? { authorization: `Basic ${Buffer.from(`me:${password}`).toString('base64')}` } : {},
    }),
  )

// Skipped for the MVP: container registries and publishing at a hostname refuse with "not available yet"
// (routes/managed-services) until the registry's bucket storage and the edge's registry serving are wired.
test.skip('starts Zot with its config and the public key that checks tokens, then checks it without a shell', async () => {
  expect((await call('GET', `/managed-services/${registry.id}`)).body).toMatchObject({ status: 'available', port: 5000 })
  const config = JSON.parse(fake.files.get(`${registry.id}:/etc/zot/config.json`)!)
  expect(config.storage.storageDriver).toMatchObject({ name: 's3', bucket: `cloudhatch-svc-${registry.id}`, accesskey: 'AK', forcepathstyle: true })
  expect(serviceBuckets.has(registry.id)).toBe(true)
  expect(config.http.auth.bearer).toEqual({ realm: 'http://localhost/v1/registry/token', service: registry.id, cert: '/etc/zot/token.pem' })
  expect(fake.files.get(`${registry.id}:/etc/zot/token.pem`)).toContain('BEGIN PUBLIC KEY')
  expect(execs.some((e) => e.instance === registry.id && e.script.startsWith('/usr/bin/zot healthcheck'))).toBe(true)
})

test.skip('issues an ES256 token for the scopes the caller may use, which the key in Zot verifies', async () => {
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

test.skip('takes an access key as the user name and password, as docker login sends them', async () => {
  const user = (await createUser({ username: 'pusher', password: 'correct horse battery', admin: true }))!
  const key = await createAccessKey(user.id)
  const signIn = (secret: string) =>
    managedServicesFeature.handle(
      new Request(`http://localhost/v1/registry/token?service=${registry.id}&scope=repository:web:push`, {
        headers: { authorization: `Basic ${Buffer.from(`${key.id}:${secret}`).toString('base64')}` },
      }),
    )
  const res = await signIn(key.secret)
  expect(res.status).toBe(200)
  const claims = JSON.parse(Buffer.from((await res.json()).token.split('.')[1], 'base64url').toString())
  expect(claims).toMatchObject({ sub: user.id, access: [{ name: 'web', actions: ['push'] }] })
  expect((await signIn(`${key.secret}x`)).status).toBe(401)
})

test('refuses a caller without a valid API token, and a service that is not a registry', async () => {
  expect((await token(`service=${registry.id}`)).status).toBe(401)
  expect((await token(`service=${registry.id}`, 'wrong-token')).status).toBe(401)
  expect((await token('service=ms-none', 'test-admin-token')).status).toBe(404)
})

test.skip('publishes the registry at a hostname in a project zone, with an ACME certificate on the edge', async () => {
  expect((await call('PUT', `/managed-services/${registry.id}/hostname`, { hostname: 'registry.other.org' })).status).toBe(403)
  const before = edge.applied
  expect((await call('PUT', `/managed-services/${registry.id}/hostname`, { hostname: 'registry.example.com' })).status).toBe(202)
  await drain()
  expect(edge.applied).toBe(before + 2) // HTTP for the challenge, then with the certificate
  const service = (await call('GET', `/managed-services/${registry.id}`)).body
  expect(service).toMatchObject({ hostname: 'registry.example.com' })
  expect(service.privateKey).toBeUndefined()
  const { config, certificates, hostnames } = await registryHaproxy()
  expect(hostnames).toEqual(['registry.example.com'])
  expect(Object.values(certificates)).toEqual(['CERT registry.example.com\nKEY'])
  expect(config).toContain(`use_backend ${registry.id} if { ssl_fc_sni -i registry.example.com }`)
  expect(config).toContain(`server zot ${service.endpoint}:5000`)
})

test('deleting the registry drops its bucket and key', async () => {
  await call('DELETE', `/managed-services/${registry.id}`)
  await drain()
  expect(serviceBuckets.has(registry.id)).toBe(false)
  expect((await registryHaproxy()).hostnames).toEqual([])
})
