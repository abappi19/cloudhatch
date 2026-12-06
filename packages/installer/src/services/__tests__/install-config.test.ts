import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { configFlags, configRows, configTemplate, exportConfig, readConfigFile, resolveConfig } from '../install-config.service'

const file = { cpus: 2, memory: 4, ports: { console: 9000, https: 8443 }, path: 'native' }

test('a flag wins over the environment, the environment over the file, the file over the default', () => {
  const { config, sources } = resolveConfig({
    flags: { cpus: '8' },
    env: { CLOUDHATCH_VM_CPUS: '6', CLOUDHATCH_VM_MEMORY: '12', CLOUDHATCH_PORT: '' },
    file,
  })
  expect(config).toMatchObject({ cpus: 8, memory: 12, path: 'native', public: false, ports: { console: 9000, https: 8443, http: 80 } })
  expect(sources).toMatchObject({ cpus: 'flag', memory: 'env', path: 'file', 'ports.console': 'file', 'ports.http': 'default', public: 'default' })
  expect(config.disk).toBeUndefined()
})

test('every bad value is named with where it came from', () => {
  expect(() =>
    resolveConfig({
      flags: { path: 'cloud', 'ports-console': '70000' },
      env: { CLOUDHATCH_VM_PUBLIC: 'maybe' },
      file: { cpus: 0, storage: { driver: 'zfs' } },
    }),
  ).toThrow(
    /storage\.driver \(file\): not a setting cloudhatch knows\n {2}--path \(flag\): .+\n {2}cpus \(file\): .+\n {2}CLOUDHATCH_VM_PUBLIC \(env\): .+\n {2}--ports-console \(flag\): .+/,
  )
})

test('the flags, the YAML file, show and the template all come from the one schema', () => {
  expect(Object.keys(configFlags())).toEqual([
    'config',
    'path',
    'cpus',
    'memory',
    'disk',
    'public',
    'ports-console',
    'ports-https',
    'ports-http',
    'ovn-public-range',
  ])
  const dir = mkdtempSync(join(tmpdir(), 'cloudhatch-config-'))
  writeFileSync(join(dir, 'config.yaml'), 'cpus: 4\nports:\n  console: 9090\n')
  expect(readConfigFile(join(dir, 'config.yaml'))).toEqual({ cpus: 4, ports: { console: 9090 } })
  expect(readConfigFile(join(dir, 'none.yaml'))).toBeUndefined()
  // A secret has no flag: a flag named like it is ignored.
  const resolved = resolveConfig({ flags: { joinToken: 'x', 'join-token': 'x' }, env: { CLOUDHATCH_JOIN_TOKEN: 'secret' }, file: { cpus: 4 } })
  expect(configRows(resolved)).toContainEqual(['cpus', '4  [file]'])
  expect(configRows(resolved)).toContainEqual(['joinToken', '(set, hidden)  [env]'])
  // The template parses back to the defaults.
  expect(resolveConfig({ file: Bun.YAML.parse(configTemplate()) }).config).toEqual(resolveConfig({}).config)
  expect(configTemplate()).toContain('ports:\n  # The console and API over plain HTTP (CLOUDHATCH_PORT)\n  console: 8080')
  const env: Record<string, string | undefined> = { CLOUDHATCH_PORT: '7000' }
  exportConfig(resolveConfig({ file: { ports: { console: 9090 }, ovnPublicRange: '203.0.113.0/28' } }), env)
  expect(env).toEqual({ CLOUDHATCH_PORT: '7000', CLOUDHATCH_OVN_PUBLIC_RANGE: '203.0.113.0/28' })
})
