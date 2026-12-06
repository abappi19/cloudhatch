import { afterAll, expect, test } from 'vitest'
import { mkdtempSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { powerdnsKey, powerdnsSteps } from '../powerdns-install.service'

const dir = mkdtempSync(join(tmpdir(), 'cloudhatch-powerdns-'))
afterAll(() => rmSync(dir, { recursive: true, force: true }))
const debian = { id: 'debian', versionId: '12', idLike: [] }

test('makes the API key once, root only, and puts it in the environment', () => {
  delete process.env.CLOUDHATCH_POWERDNS_API_KEY
  const path = join(dir, 'etc/powerdns.env')
  const key = powerdnsKey(path)!
  expect(key).toHaveLength(40)
  expect(statSync(path).mode & 0o777).toBe(0o600)
  expect(powerdnsKey(path)).toBe(key)
  expect(process.env.CLOUDHATCH_POWERDNS_API_KEY).toBe(key)
  expect(powerdnsKey('/proc/no/such/dir/powerdns.env')).toBeUndefined()
})

test('installs PowerDNS with its SQLite schema, the key and the API on loopback', () => {
  const steps = powerdnsSteps(debian, 'k3y', '192.0.2.5')
  expect(steps).toContainEqual({ run: ['apt-get', 'install', '-y', 'pdns-server', 'pdns-backend-sqlite3', 'sqlite3'] })
  expect(steps).toContainEqual({
    run: [
      'sh',
      '-c',
      'test -f /var/lib/cloudhatch/powerdns/powerdns.sqlite3 || sqlite3 /var/lib/cloudhatch/powerdns/powerdns.sqlite3 < /usr/share/pdns-backend-sqlite3/schema/schema.sqlite3.sql',
    ],
  })
  // The package's bind.conf is diverted before pdns restarts, since its bind-* settings stop pdns under launch=gsqlite3.
  const divert = steps.findIndex((s) => 'run' in s && s.run[0] === 'dpkg-divert')
  expect(steps[divert]).toEqual({
    run: ['dpkg-divert', '--local', '--rename', '--add', '--divert', '/etc/powerdns/pdns.d/bind.conf.disabled-by-cloudhatch', '/etc/powerdns/pdns.d/bind.conf'],
  })
  expect(divert).toBeLessThan(steps.findIndex((s) => 'run' in s && s.run.join(' ') === 'systemctl restart pdns'))
  const conf = steps.find((s) => 'write' in s) as { write: string; content: string }
  expect(conf.write).toBe('/etc/powerdns/pdns.d/cloudhatch.conf')
  expect(conf.content).toContain('api-key=k3y\n')
  expect(conf.content).toContain('webserver-address=127.0.0.1\n')
  expect(conf.content).toContain('local-address=192.0.2.5\n')
  expect(conf.content).toContain('gsqlite3-database=/var/lib/cloudhatch/powerdns/powerdns.sqlite3\n')
  expect(() => powerdnsSteps({ id: 'fedora', versionId: '41', idLike: [] }, 'k')).toThrow('not supported yet')
})
