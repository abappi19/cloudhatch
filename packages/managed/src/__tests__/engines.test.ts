import { readdirSync, readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { engines } from '../consts/engines.const'
import { instanceSpec, newCredentials } from '../utils/instance.util'

const vendor = new URL('../../../../vendor/', import.meta.url)
// Copyleft engines run unmodified as their own image; nothing of theirs is copied into this repo.
const allowed = ['PostgreSQL', 'BSD-3-Clause', 'Apache-2.0', 'MIT', 'GPL-2.0-only']

test.each(Object.entries(engines))('%s pins each version to a vendor manifest by digest, under a licence we can run', (name, engine) => {
  expect(Object.keys(engine.versions).length).toBeGreaterThan(0)
  for (const manifest of Object.values(engine.versions)) {
    // The manifest the engine imports is the one in vendor/<name>/<version>/ (a variant such as -pitr shares its folder).
    expect(readdirSync(new URL(`${manifest.name}/`, vendor))).toContain(manifest.version)
    expect(name.startsWith(manifest.name)).toBe(true)
    expect(allowed).toContain(manifest.licence)
    // Our own image is built from its Containerfile; it has a digest once published.
    if (manifest.build) {
      expect(readFileSync(new URL(`${manifest.name}/${manifest.version}/pitr/${manifest.build}`, vendor), 'utf8')).toContain('@sha256:')
      continue
    }
    expect(manifest.oci.digest).toMatch(/^sha256:[0-9a-f]{64}$/)
    expect(Object.keys(manifest.oci.platforms).sort()).toEqual(['linux/amd64', 'linux/arm64'])
    for (const digest of Object.values(manifest.oci.platforms)) expect(digest).toMatch(/^sha256:[0-9a-f]{64}$/)
  }
  expect(engine.port).toBeGreaterThan(0)
  if (engine.requires) expect(engines[engine.requires.engine as keyof typeof engines].versions[engine.requires.version]).toBeDefined()
})

test('every vendor folder of an engine is offered', () => {
  for (const [name, engine] of Object.entries(engines)) {
    if (Object.values(engine.versions).some((m) => m.build)) continue
    const offered = Object.values(engine.versions).map((m) => m.version)
    expect(readdirSync(new URL(`${name}/`, vendor)).sort()).toEqual(offered.sort())
    for (const version of offered) JSON.parse(readFileSync(new URL(`${name}/${version}/manifest.json`, vendor), 'utf8'))
  }
})

test('builds an OCI app container pinned by digest, sized, with its disk and NIC', () => {
  const credentials = newCredentials()
  expect(credentials.password).toMatch(/^[\w-]{32}$/)
  const spec = instanceSpec(engines.postgresql, { name: 'ms-1', version: '17', size: 'medium', storageGb: 20, nic: { type: 'nic', network: 'n' }, credentials })
  expect(spec).toMatchObject({
    name: 'ms-1',
    type: 'container',
    source: { protocol: 'oci', server: 'https://docker.io', alias: `library/postgres@${engines.postgresql.versions['17'].oci.digest}` },
    config: { 'environment.POSTGRES_PASSWORD': credentials.password, 'limits.cpu': '2', 'limits.memory': '4096MiB' },
    devices: { eth0: { type: 'nic', network: 'n' }, root: { size: '20GiB' } },
    start: true,
  })
})
