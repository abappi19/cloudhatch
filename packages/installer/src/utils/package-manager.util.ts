import type { InstallStep } from '../services/incus-install.service'
import type { OsRelease } from './os-release.util'

/** The package managers cloudhatch installs its host packages with. */
export type PackageManager = 'apt' | 'dnf' | 'pacman' | 'zypper' | 'apk' | 'xbps' | 'emerge'

/** A component's package names under each package manager; a manager left out has no native route for it. */
export type PackageNames = Partial<Record<PackageManager, string[]>>

// The os-release IDs (ID or ID_LIKE) of each family, checked in this order.
const FAMILIES: [PackageManager, string[]][] = [
  ['apt', ['debian', 'ubuntu']],
  ['dnf', ['fedora', 'rhel', 'centos']],
  ['pacman', ['arch']],
  ['zypper', ['suse', 'opensuse']],
  ['apk', ['alpine']],
  ['xbps', ['void']],
  ['emerge', ['gentoo']],
]
const BINARY: Record<PackageManager, string> = {
  apt: 'apt-get',
  dnf: 'dnf',
  pacman: 'pacman',
  zypper: 'zypper',
  apk: 'apk',
  xbps: 'xbps-install',
  emerge: 'emerge',
}

/** The family's package manager from ID and ID_LIKE, else the first one on the PATH, else undefined. */
export function packageManager(os: OsRelease, which: (bin: string) => string | null = Bun.which): PackageManager | undefined {
  const ids = [os.id, ...os.idLike]
  return (
    FAMILIES.find(([, family]) => family.some((id) => ids.includes(id) || ids.some((i) => i.startsWith(`${id}-`))))?.[0] ??
    FAMILIES.map(([manager]) => manager).find((manager) => which(BINARY[manager]) !== null)
  )
}

/** The steps that install `packages` with `manager`, without questions. */
export function installPackages(manager: PackageManager, packages: string[]): InstallStep[] {
  if (manager === 'apt') return [{ run: ['apt-get', 'update'] }, { run: ['apt-get', 'install', '-y', ...packages] }]
  const command: Record<Exclude<PackageManager, 'apt'>, string[]> = {
    dnf: ['dnf', 'install', '-y'],
    pacman: ['pacman', '-S', '--needed', '--noconfirm'],
    zypper: ['zypper', '-n', 'in'],
    apk: ['apk', 'add'],
    xbps: ['xbps-install', '-Sy'],
    emerge: ['emerge', '--noreplace'],
  }
  return [{ run: [...command[manager], ...packages] }]
}

/** The steps that install component `what` from this distro's packages. Throws when the distro has no route for it. */
export function nativeInstall(os: OsRelease, what: string, names: PackageNames, which?: (bin: string) => string | null): InstallStep[] {
  const manager = packageManager(os, which)
  const packages = manager && names[manager]
  if (!packages) throw new Error(`Installing ${what} on ${os.id} ${os.versionId} is not supported yet.`)
  return installPackages(manager, packages)
}
