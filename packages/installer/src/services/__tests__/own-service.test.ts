import { expect, test } from 'vitest'
import { ownServiceFile, runningBinary, stableBinary, startCommand } from '../own-service.service'

test('a plain binary install gets the systemd unit or an OpenRC script, and a packaged one keeps its own', () => {
  const unit = ownServiceFile('systemd', '/usr/local/bin/cloudhatch', () => false)
  expect(unit).toMatchObject({ path: '/etc/systemd/system/cloudhatch.service', mode: 0o644 })
  expect(unit!.content).toContain('ExecStart=/usr/local/bin/cloudhatch serve')
  expect(ownServiceFile('systemd', '/usr/bin/cloudhatch', (path) => path === '/lib/systemd/system/cloudhatch.service')).toBeUndefined()
  const script = ownServiceFile('openrc', '/usr/local/bin/cloudhatch', () => false)
  expect(script).toMatchObject({ path: '/etc/init.d/cloudhatch', mode: 0o755 })
  expect(script!.content).toContain('command="/usr/local/bin/cloudhatch"')
  expect(ownServiceFile(undefined, '/usr/local/bin/cloudhatch', () => false)).toBeUndefined()
  // A unit an earlier run wrote is rewritten; only a package's own stays.
  expect(ownServiceFile('systemd', '/usr/local/bin/cloudhatch', (path) => path === '/etc/systemd/system/cloudhatch.service')).toBeDefined()
  expect([startCommand('systemd'), startCommand('openrc')]).toEqual([
    'systemctl enable --now cloudhatch',
    'rc-update add cloudhatch default && rc-service cloudhatch start',
  ])
  expect(startCommand(undefined)).toContain('cloudhatch serve')
})

test('the service runs cloudhatch from a system folder, so a binary run from /tmp or home is copied to /usr/local/bin', () => {
  expect(['/usr/bin/cloudhatch', '/usr/local/bin/cloudhatch', '/usr/sbin/cloudhatch', '/opt/cloudhatch/cloudhatch'].map(stableBinary)).toEqual([
    '/usr/bin/cloudhatch',
    '/usr/local/bin/cloudhatch',
    '/usr/sbin/cloudhatch',
    '/opt/cloudhatch/cloudhatch',
  ])
  for (const path of ['/tmp/ch/cloudhatch-linux-x64/cloudhatch', '/home/me/Downloads/cloudhatch', '/usr/binx/cloudhatch'])
    expect(stableBinary(path)).toBe('/usr/local/bin/cloudhatch')
})

test('a binary replaced while it runs still names its own path', () => {
  expect(runningBinary('/usr/local/bin/cloudhatch (deleted)')).toBe('/usr/local/bin/cloudhatch')
  expect(runningBinary('/usr/local/bin/cloudhatch')).toBe('/usr/local/bin/cloudhatch')
})
