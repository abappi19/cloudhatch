import { expect, test } from 'vitest'
import { wireguardInstallSteps } from '../wireguard-install.service'

test('installs wireguard-tools with the distro package manager, and nothing when wg is there', () => {
  expect(wireguardInstallSteps({ id: 'ubuntu', versionId: '24.04', idLike: ['debian'] }, false)).toEqual([
    { run: ['apt-get', 'update'] },
    { run: ['apt-get', 'install', '-y', 'wireguard-tools'] },
  ])
  expect(wireguardInstallSteps({ id: 'debian', versionId: '13', idLike: [] }, false)).toEqual([
    { run: ['apt-get', 'update'] },
    { run: ['apt-get', 'install', '-y', 'wireguard-tools'] },
  ])
  expect(wireguardInstallSteps({ id: 'fedora', versionId: '41', idLike: [] }, false)).toEqual([{ run: ['dnf', 'install', '-y', 'wireguard-tools'] }])
  expect(wireguardInstallSteps({ id: 'debian', versionId: '13', idLike: [] }, true)).toEqual([])
  expect(() => wireguardInstallSteps({ id: 'plan9', versionId: '', idLike: [] }, false, () => null)).toThrow('not supported')
})
