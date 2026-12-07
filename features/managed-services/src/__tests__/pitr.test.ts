import { expect, test } from 'vitest'
import { engines } from '@cloudhatch/managed'
import { call, drain, execs, fake, images, serviceBuckets } from './fixtures'

const create = (name = 'ledger') => call('POST', '/managed-services', { name, engine: 'postgresql-pitr', version: '17', size: 'small', subnetId: 'subnet-1' })

test("refuses our own image's version until it is published with a digest", async () => {
  expect((await create()).status).toBe(400)
})

test('archives WAL to the project bucket and makes a new service at a point in time from it', async () => {
  // As if the image were published.
  const oci = engines['postgresql-pitr'].versions['17']!.oci
  Object.assign(oci, { server: 'https://registry.example.com', repository: 'cloudhatch/postgresql-pitr', digest: `sha256:${'a'.repeat(64)}` })
  images.push(`${oci.repository}@${oci.digest}`)

  const { body: source } = await create()
  await drain()
  expect((await call('GET', `/managed-services/${source.id}`)).body.status).toBe('available')
  expect(serviceBuckets.has('postgresql-pitr')).toBe(true)
  expect(fake.files.get(`${source.id}:/etc/pgbackrest/pgbackrest.conf`)).toContain(`repo1-path=/${source.id}`)
  expect(fake.instances.get(source.id)!.config['oci.entrypoint']).toBe('/usr/local/bin/cloudhatch-start.sh')
  const ran = execs.filter((e) => e.instance === source.id).map((e) => e.script)
  expect(ran.some((s) => s.includes("'stanza-create'"))).toBe(true)
  expect(ran.some((s) => s.includes("'--type=full' 'backup'"))).toBe(true)

  const time = new Date().toISOString()
  expect((await call('POST', `/managed-services/${source.id}/restore-to-time`, { name: 'ledger-old', time: '2000-01-01T00:00:00Z' })).status).toBe(400)
  const { status, body: copy } = await call('POST', `/managed-services/${source.id}/restore-to-time`, { name: 'ledger-old', time })
  expect(status).toBe(202)
  await drain()
  const start = fake.files.get(`${copy.id}:/usr/local/bin/cloudhatch-start.sh`)!
  expect(start).toContain(`--repo1-path=/${source.id} --type=time "--target=${time}" --target-action=promote restore`)
  expect(fake.files.get(`${copy.id}:/etc/pgbackrest/pgbackrest.conf`)).toContain(`repo1-path=/${copy.id}`)

  // The project bucket stays while the copy uses it.
  await call('DELETE', `/managed-services/${source.id}?skipFinalBackup=true`)
  await drain()
  expect(serviceBuckets.has('postgresql-pitr')).toBe(true)
})

test('only a PITR service restores to a time', async () => {
  const { body } = await call('POST', '/managed-services', { name: 'plain', engine: 'postgresql', version: '17', size: 'small', subnetId: 'subnet-1' })
  expect((await call('POST', `/managed-services/${body.id}/restore-to-time`, { name: 'x', time: new Date().toISOString() })).status).toBe(400)
})
