import { existsSync, readFileSync, statfsSync } from 'node:fs'
import { totalmem } from 'node:os'
import { INCUS } from '../consts/incus.const'
import { parseOsRelease, type OsRelease } from '../utils/os-release.util'
import { describePath, type HostFacts, hostFacts, hostPath } from './host-path.service'
import type { StorageDriver } from '../utils/preseed.util'

/** What the preflight checks look at, read from the machine by `machineFacts`. */
export type MachineFacts = {
  os: OsRelease
  arch: string // Debian's names: amd64, arm64
  root: boolean
  kvm: boolean
  cgroup2: boolean
  freeDiskGb: number
  memoryGb: number
  zfs: boolean
  lvm: boolean
  host: HostFacts
}

export type Check = { name: string; ok: boolean; detail: string; required: boolean }

const MIN_DISK_GB = 20
const MIN_MEMORY_GB = 2
const ARCH: Record<string, string> = { x64: 'amd64', arm64: 'arm64' }

/** Reads the facts from this machine. */
export function machineFacts(): MachineFacts {
  const disk = statfsSync(existsSync('/var/lib') ? '/var/lib' : '/')
  return {
    os: parseOsRelease(existsSync('/etc/os-release') ? readFileSync('/etc/os-release', 'utf8') : ''),
    arch: ARCH[process.arch] ?? process.arch,
    root: process.getuid?.() === 0,
    kvm: existsSync('/dev/kvm'),
    cgroup2: existsSync('/sys/fs/cgroup/cgroup.controllers'),
    freeDiskGb: Math.floor((disk.bavail * disk.bsize) / 1024 ** 3),
    memoryGb: Math.floor(totalmem() / 1024 ** 3),
    zfs: existsSync('/sys/module/zfs'),
    lvm: Bun.which('lvcreate') !== null,
    host: hostFacts(),
  }
}

/** The pool driver a new node gets: ZFS where the module is loaded, else LVM thin, else plain directories. */
export const storageDriver = (facts: MachineFacts): StorageDriver => (facts.zfs ? 'zfs' : facts.lvm ? 'lvm' : 'dir')

/** Checks the facts against what a node needs. A failed required check stops the install. */
export function preflight(facts: MachineFacts): Check[] {
  let path: Check
  try {
    path = { name: 'distro', ok: true, required: true, detail: describePath(facts.os, hostPath(facts.os, facts.host)) }
  } catch (error) {
    path = { name: 'distro', ok: false, required: true, detail: (error as Error).message }
  }
  return [
    { name: 'root', ok: facts.root, required: true, detail: facts.root ? 'running as root' : 'run it with sudo' },
    path,
    { name: 'arch', ok: INCUS.arches.includes(facts.arch), required: true, detail: facts.arch },
    { name: 'cgroup2', ok: facts.cgroup2, required: true, detail: facts.cgroup2 ? 'cgroups v2' : 'cgroups v2 is needed (systemd.unified_cgroup_hierarchy=1)' },
    { name: 'disk', ok: facts.freeDiskGb >= MIN_DISK_GB, required: true, detail: `${facts.freeDiskGb} GB free under /var/lib, ${MIN_DISK_GB} GB needed` },
    { name: 'memory', ok: facts.memoryGb >= MIN_MEMORY_GB, required: true, detail: `${facts.memoryGb} GB, ${MIN_MEMORY_GB} GB needed` },
    {
      name: 'kvm',
      ok: facts.kvm,
      required: false,
      detail: facts.kvm
        ? '/dev/kvm is there: VMs and containers'
        : 'no usable /dev/kvm (VT-x/AMD-V off in the BIOS, no nested virtualisation, or the kvm module not loaded): this node will run containers only',
    },
    { name: 'storage', ok: true, required: false, detail: `storage pool driver: ${storageDriver(facts)}` },
  ]
}
