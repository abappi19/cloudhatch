import { expect, test } from 'vitest'
import { ownServiceFile, startCommand } from '../own-service.service'

test('a plain binary install gets the systemd unit or an OpenRC script, and a packaged one keeps its own', () => {
  const unit = ownServiceFile('systemd', '/usr/local/bin/cloudhatch', () => false)
  expect(unit).toMatchObject({ path: '/etc/systemd/system/cloudhatch.service', mode: 0o644 })
  expect(unit!.content).toContain('ExecStart=/usr/local/bin/cloudhatch serve')
  expect(ownServiceFile('systemd', '/usr/bin/cloudhatch', (path) => path === '/lib/systemd/system/cloudhatch.service')).toBeUndefined()
  const script = ownServiceFile('openrc', '/usr/local/bin/cloudhatch', () => false)
  expect(script).toMatchObject({ path: '/etc/init.d/cloudhatch', mode: 0o755 })
  expect(script!.content).toContain('command="/usr/local/bin/cloudhatch"')
  expect(ownServiceFile(undefined, '/usr/local/bin/cloudhatch', () => false)).toBeUndefined()
  expect([startCommand('systemd'), startCommand('openrc')]).toEqual([
    'systemctl enable --now cloudhatch',
    'rc-update add cloudhatch default && rc-service cloudhatch start',
  ])
  expect(startCommand(undefined)).toContain('cloudhatch serve')
})
