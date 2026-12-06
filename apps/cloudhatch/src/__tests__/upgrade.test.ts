import { Database } from 'bun:sqlite'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import type { InstallStep } from '@cloudhatch/installer/incus-install'
import type { Release } from '@cloudhatch/installer/release'
import { installMethod, pendingMigrations, runUpgrade, upgradeSteps } from '../services/upgrade.service'

const release: Release = {
  version: '9.0.0',
  notes: '# cloudhatch 9.0.0\n\n## Changed defaults\n\n- Root disks are 20 GB.\n',
  migrations: [
    { tag: '0001_a', when: 1000 },
    { tag: '0002_b', when: 2000 },
  ],
  base: 'https://example.com/v9.0.0',
  sha256: (file) => `sum-of-${file}`,
}

test('the install method comes from where the binary is', () => {
  expect(installMethod('/opt/homebrew/Cellar/cloudhatch/0.1.0/bin/cloudhatch', () => null)).toBe('brew')
  expect(installMethod('/usr/bin/cloudhatch', (cmd) => (cmd === 'dpkg' ? '/usr/bin/dpkg' : null))).toBe('deb')
  expect(installMethod('/usr/bin/cloudhatch', (cmd) => (cmd === 'rpm' ? '/usr/bin/rpm' : null))).toBe('rpm')
  expect(installMethod('/usr/local/bin/cloudhatch', () => '/usr/bin/dpkg')).toBe('binary')
})

test('each method upgrades through its own package manager, checked against the signed sums', () => {
  expect(upgradeSteps('deb', release, { arch: 'arm64' })).toEqual([
    { download: 'https://example.com/v9.0.0/cloudhatch-linux-arm64.deb', sha256: 'sum-of-cloudhatch-linux-arm64.deb', to: '/tmp/cloudhatch-upgrade.deb' },
    { run: ['apt-get', 'install', '-y', '/tmp/cloudhatch-upgrade.deb'] },
  ])
  expect(upgradeSteps('rpm', release, { arch: 'x64' })[1]).toEqual({ run: ['dnf', 'install', '-y', '/tmp/cloudhatch-upgrade.rpm'] })
  expect(upgradeSteps('brew', release)).toEqual([
    { run: ['brew', 'upgrade', 'abappi19/tap/cloudhatch'] },
    { run: ['brew', 'services', 'restart', 'cloudhatch'] },
  ])
  expect(upgradeSteps('binary', release, { execPath: '/usr/local/bin/cloudhatch', platform: 'linux', arch: 'x64', systemd: true })).toEqual([
    { download: 'https://example.com/v9.0.0/cloudhatch-linux-x64', sha256: 'sum-of-cloudhatch-linux-x64', to: '/usr/local/bin/cloudhatch.new' },
    { run: ['chmod', '755', '/usr/local/bin/cloudhatch.new'] },
    { run: ['mv', '/usr/local/bin/cloudhatch.new', '/usr/local/bin/cloudhatch'] },
    { run: ['systemctl', 'restart', 'cloudhatch'] },
  ])
})

test('the pending migrations are the ones newer than the database has', () => {
  const path = join(mkdtempSync(join(tmpdir(), 'upgrade-')), 'cloudhatch.db')
  expect(pendingMigrations(release.migrations, path)).toEqual([])
  const db = new Database(path)
  db.run('CREATE TABLE __drizzle_migrations (id INTEGER PRIMARY KEY, hash TEXT, created_at NUMERIC)')
  db.run('INSERT INTO __drizzle_migrations (hash, created_at) VALUES (?, ?)', ['x', 1000])
  db.close()
  expect(pendingMigrations(release.migrations, path)).toEqual([{ tag: '0002_b', when: 2000 }])
})

test('upgrade previews the change, asks, then runs the steps', async () => {
  const lines: string[] = []
  const ran: InstallStep[][] = []
  const deps = {
    out: (l: string) => lines.push(l),
    fetch: async () => release,
    run: async (s: InstallStep[]) => {
      ran.push(s)
    },
    method: 'brew' as const,
  }
  expect(await runUpgrade([], { ...deps, prompt: async () => false })).toBe(1)
  expect(ran).toEqual([])
  expect(lines.join('\n')).toContain('→ 9.0.0')
  expect(lines.join('\n')).toContain('Changed defaults:\n- Root disks are 20 GB.')
  expect(await runUpgrade(['--yes'], { ...deps, prompt: async () => false })).toBe(0)
  expect(ran[0]![0]).toEqual({ run: ['brew', 'upgrade', 'abappi19/tap/cloudhatch'] })
  expect(lines.at(-1)).toBe('Upgraded to 9.0.0.')
  expect(await runUpgrade([], { ...deps, fetch: async () => ({ ...release, version: '0.0.1' }) })).toBe(0)
  expect(lines.at(-1)).toMatch(/is up to date/)
})
