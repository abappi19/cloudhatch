import { afterAll, expect, test } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { clusterHealthReport, collectBundle, redact, writeBundle } from '../services/support-bundle.service'

const dir = mkdtempSync(join(tmpdir(), 'cloudhatch-bundle-test-'))
afterAll(() => rmSync(dir, { recursive: true, force: true }))

const SECRETS = [
  'n0de-s3cret-planted-value',
  'v1.AAAAAAAAAAAAAAAA.BBBBBBBBBBBBBBBBBBBBBB.CCCCCCCC',
  'mHkK8jsPqz0xTnL3c5VbR2yWfA9dE7uI1oG4hJ6kLsM=',
  'adm1n-t0ken-planted',
  'hunter2-planted',
]
const PEM = '-----BEGIN PRIVATE KEY-----\nMIIEvQIBADANBgkqhkiG9w0BAQEFAASC\n-----END PRIVATE KEY-----'

test('redacts names with key, token, secret or password, PEM keys, sealed values, bearer tokens and long keys', () => {
  const text = redact(
    `{"secret": "${SECRETS[0]}", "url": "https://cp:9444"}\nprivate key: ${SECRETS[2]}\nAuthorization: Bearer ${SECRETS[3]}\nsealed ${SECRETS[1]}\nPASSWORD=${SECRETS[4]}\n${PEM}\nnode node-0123456789abcdef0 ready`,
  )
  for (const secret of [...SECRETS, 'MIIEvQIBADAN']) expect(text).not.toContain(secret)
  expect(text).toContain('https://cp:9444')
  expect(text).toContain('node node-0123456789abcdef0 ready')
})

test('a planted secret in any source never reaches the bundle', async () => {
  const nodeConfig = join(dir, 'node.json')
  writeFileSync(nodeConfig, JSON.stringify({ url: 'https://cp:9444', nodeId: 'node-1', secret: SECRETS[0], key: PEM, certificate: 'x', ca: 'y' }))
  const files = await collectBundle({
    version: '1.2.3',
    nodeConfig,
    status: async () => `cloudhatch runs here\ntoken=${SECRETS[3]}`,
    clusterHealth: async () => ({ nodes: 1, jobs: { recentFailures: [{ kind: 'site.provision', error: `bad password: ${SECRETS[4]}` }] } }),
    run: async (cmd) => `$ ${cmd.join(' ')}\npublic key: ${SECRETS[2]}\napi-key=${SECRETS[0]} ${SECRETS[1]}`,
  })
  expect(Object.keys(files)).toEqual(
    expect.arrayContaining([
      'version.txt',
      'node-config.json',
      'status.txt',
      'cluster-health.json',
      'journal/cloudhatch.log',
      'journal/pdns.log',
      'incus.txt',
      'wireguard.txt',
      'ovn.txt',
    ]),
  )
  const out = await writeBundle(files, join(dir, 'bundle.tar.gz'))
  const listing = Bun.spawnSync(['tar', '-xzOf', out]).stdout.toString()
  expect(listing).toContain('cloudhatch 1.2.3')
  expect(listing).toContain('$ incus cluster list')
  for (const secret of [...SECRETS, 'MIIEvQIBADAN']) expect(listing).not.toContain(secret)
})

test('on the control plane it reads the health from the database, with no token', async () => {
  const health = (await clusterHealthReport([], undefined, true)) as { jobs: { failedLastDay: number } }
  expect(health.jobs.failedLastDay).toBe(0)
  expect(await clusterHealthReport([], undefined, false)).toBe('No local control plane answered /v1/cluster/health.')
})
