import { afterAll, expect, test } from 'vitest'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { edgePorts, haproxySteps } from '../haproxy-install.service'

const dir = mkdtempSync(join(tmpdir(), 'cloudhatch-edge-'))
afterAll(() => rmSync(dir, { recursive: true, force: true }))

test("moves the control plane's ports once, keeping what the file sets already", () => {
  const path = join(dir, 'cloudhatch.env')
  writeFileSync(path, 'CLOUDHATCH_PORT=9090\nCLOUDHATCH_HTTP_PORT=8088')
  edgePorts(path)
  edgePorts(path)
  expect(readFileSync(path, 'utf8')).toBe('CLOUDHATCH_PORT=9090\nCLOUDHATCH_HTTP_PORT=8088\nCLOUDHATCH_HTTPS_PORT=9443\n')
})

test('installs HAProxy with the distro package manager and starts it', () => {
  expect(haproxySteps({ id: 'ubuntu', versionId: '24.04', idLike: ['debian'] }, undefined, 'systemd')).toEqual([
    { run: ['apt-get', 'update'] },
    { run: ['apt-get', 'install', '-y', 'haproxy'] },
    // /run/haproxy, where the distro's config binds its admin socket, made on every start, not only at boot.
    { write: '/etc/systemd/system/haproxy.service.d/cloudhatch.conf', content: '[Service]\nRuntimeDirectory=haproxy\nRuntimeDirectoryPreserve=yes\n' },
    { run: ['systemctl', 'daemon-reload'] },
    { run: ['systemctl', 'enable', '--now', 'haproxy'] },
  ])
  expect(haproxySteps({ id: 'fedora', versionId: '41', idLike: [] })[0]).toEqual({ run: ['dnf', 'install', '-y', 'haproxy'] })
  expect(() => haproxySteps({ id: 'plan9', versionId: '', idLike: [] }, () => null)).toThrow('not supported yet')
})
