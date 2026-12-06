import { expect, test } from 'vitest'
import { qemuImgInstallSteps } from '../qemu-img-install.service'

test('installs qemu-img with the distro package manager, and nothing when it is there', () => {
  expect(qemuImgInstallSteps({ id: 'ubuntu', versionId: '24.04', idLike: ['debian'] }, false)).toEqual([
    { run: ['apt-get', 'update'] },
    { run: ['apt-get', 'install', '-y', 'qemu-utils'] },
  ])
  expect(qemuImgInstallSteps({ id: 'fedora', versionId: '41', idLike: [] }, false)).toEqual([{ run: ['dnf', 'install', '-y', 'qemu-img'] }])
  expect(qemuImgInstallSteps({ id: 'debian', versionId: '13', idLike: [] }, true)).toEqual([])
  expect(() => qemuImgInstallSteps({ id: 'plan9', versionId: '', idLike: [] }, false, () => null)).toThrow('not supported')
})
