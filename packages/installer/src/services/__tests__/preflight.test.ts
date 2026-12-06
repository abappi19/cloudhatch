import { expect, test } from 'vitest'
import { parseOsRelease } from '../../utils/os-release.util'
import { preflight, storageDriver, type MachineFacts } from '../preflight.service'

const DEBIAN_13 = `PRETTY_NAME="Debian GNU/Linux 13 (trixie)"
NAME="Debian GNU/Linux"
VERSION_ID="13"
ID=debian
HOME_URL="https://www.debian.org/"`

const node: MachineFacts = {
  os: parseOsRelease(DEBIAN_13),
  arch: 'amd64',
  root: true,
  kvm: true,
  cgroup2: true,
  freeDiskGb: 100,
  memoryGb: 8,
  zfs: false,
  lvm: true,
  host: { which: () => null, init: 'systemd', immutable: false },
}
const failed = (facts: MachineFacts) =>
  preflight(facts)
    .filter((c) => c.required && !c.ok)
    .map((c) => c.name)

test('parses /etc/os-release', () => {
  expect(parseOsRelease(DEBIAN_13)).toEqual({ id: 'debian', versionId: '13', idLike: [] })
  expect(parseOsRelease('ID=ubuntu\nID_LIKE=debian\nVERSION_ID="24.04"\n')).toEqual({ id: 'ubuntu', versionId: '24.04', idLike: ['debian'] })
})

test('a supported machine passes, and a machine without KVM still passes as containers only', () => {
  expect(failed(node)).toEqual([])
  expect(preflight({ ...node, kvm: false }).find((c) => c.name === 'kvm')).toMatchObject({
    ok: false,
    required: false,
    detail: 'no usable /dev/kvm (VT-x/AMD-V off in the BIOS, no nested virtualisation, or the kvm module not loaded): this node will run containers only',
  })
})

test('each missing requirement is named', () => {
  expect(failed({ ...node, root: false, os: parseOsRelease('ID=nixos\n'), arch: 'riscv64', cgroup2: false, freeDiskGb: 5, memoryGb: 1 })).toEqual([
    'root',
    'distro',
    'arch',
    'cgroup2',
    'disk',
    'memory',
  ])
  expect(failed({ ...node, os: parseOsRelease('ID=fedora\nVERSION_ID=43\n') })).toEqual([])
})

test('picks ZFS, then LVM, then plain directories for the storage pool', () => {
  expect(storageDriver({ ...node, zfs: true })).toBe('zfs')
  expect(storageDriver(node)).toBe('lvm')
  expect(storageDriver({ ...node, lvm: false })).toBe('dir')
})
