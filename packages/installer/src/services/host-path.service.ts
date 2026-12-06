import { existsSync } from 'node:fs'
import { INCUS } from '../consts/incus.const'
import { type InitSystem, initSystem } from '../utils/init-system.util'
import type { OsRelease } from '../utils/os-release.util'
import { nativeInstall, packageManager, type PackageManager, type PackageNames } from '../utils/package-manager.util'
import { HAPROXY } from './haproxy-install.service'
import { incusInstallSteps, type InstallStep } from './incus-install.service'
import { QEMU_IMG } from './qemu-img-install.service'
import { WIREGUARD } from './wireguard-install.service'

/** How this Linux host runs its node: on the host from its own packages, or inside a Lima VM as on a Mac. */
export type HostPath = { native: PackageManager | 'installed' } | { vm: string }

/** What `hostPath` looks at; `hostFacts` reads it from this machine. */
export type HostFacts = { which: (bin: string) => string | null; init: InitSystem; immutable: boolean }

export const hostFacts = (): HostFacts => ({ which: Bun.which, init: initSystem(), immutable: existsSync('/run/ostree-booted') })

/**
 * Picks the path for the whole host, never a mix: native when every package a node needs (Incus,
 * wireguard-tools, qemu-img, HAProxy) is already installed or has a package on this distro, else the VM.
 * OVN is left out, as only clusters of two or more nodes need it, and so is PowerDNS, which the DNS service
 * needs and nothing else. NixOS throws: it installs only from its configuration.
 */
export function hostPath(os: OsRelease, { which, init, immutable }: HostFacts = hostFacts()): HostPath {
  if (os.id === 'nixos')
    throw new Error('On NixOS, add `virtualisation.incus.enable = true;` to your configuration.nix, run `nixos-rebuild switch`, then run this again.')
  if (immutable) return { vm: 'the system is image-based (ostree), so packages cannot be installed on it' }
  if (!init) return { vm: 'it runs neither systemd nor OpenRC to keep Incus running' }
  const manager = packageManager(os, which)
  const missing = [
    !which('incus') && !canInstall(() => incusInstallSteps(os, INCUS, which, init)) && 'Incus',
    !which('wg') && !(manager && WIREGUARD[manager]) && 'wireguard-tools',
    !which('qemu-img') && !(manager && QEMU_IMG[manager]) && 'qemu-img',
    !which('haproxy') && !(manager && HAPROXY[manager]) && 'HAProxy',
  ].filter(Boolean)
  if (missing.length) return { vm: `${[os.id, os.versionId].filter(Boolean).join(' ')} has no package for ${missing.join(', ')}` }
  return { native: ['incus', 'wg', 'qemu-img', 'haproxy'].every((bin) => which(bin)) ? 'installed' : manager! }
}

const canInstall = (steps: () => unknown) => {
  try {
    steps()
    return true
  } catch {
    return false
  }
}

/** The one line that says which path the install takes. */
export const describePath = (os: OsRelease, path: HostPath) =>
  'native' in path
    ? path.native === 'installed'
      ? `Detected ${os.id}, with every package a node needs already installed`
      : `Detected ${os.id} (${path.native}), installing Incus and the node's packages natively`
    : `Detected ${os.id || 'an unknown Linux'}: ${path.vm}, so the node runs in a Lima VM`

/** The packages with `qemu-system-<arch>` and `qemu-img`, which Lima runs the VM with on Linux. */
export const qemuPackages = (arch: 'x86_64' | 'aarch64'): PackageNames => ({
  apt: [arch === 'x86_64' ? 'qemu-system-x86' : 'qemu-system-arm', 'qemu-utils'],
  dnf: ['qemu-kvm', 'qemu-img'],
  pacman: ['qemu-base'],
  zypper: ['qemu', 'qemu-tools'],
  apk: [`qemu-system-${arch}`, 'qemu-img'],
})

/**
 * The steps that install QEMU for the VM path, none when it's there. They need root, so the caller runs them
 * with sudo. Throws, naming what to install, on a distro with no package for it.
 */
export function qemuSteps(os: OsRelease, arch: 'x86_64' | 'aarch64', which: (bin: string) => string | null = Bun.which): InstallStep[] {
  if (which(`qemu-system-${arch}`) && which('qemu-img')) return []
  try {
    return nativeInstall(os, 'QEMU', qemuPackages(arch), which)
  } catch {
    throw new Error(`Install QEMU (qemu-system-${arch} and qemu-img) with your package manager: Lima runs the node's VM with it.`)
  }
}
