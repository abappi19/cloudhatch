import type { OsRelease } from '../utils/os-release.util'
import type { InstallStep } from './incus-install.service'

/**
 * The steps that install `wg` and `wg-quick` for the node overlay (vendor/wireguard-tools), none when `wg`
 * is already there. The package has the same name on Debian, Ubuntu and Fedora; a Mac runs this inside its
 * Lima VM. Throws for a distro that is neither apt nor dnf based.
 */
export function wireguardInstallSteps(os: OsRelease, installed = Bun.which('wg') !== null): InstallStep[] {
  if (installed) return []
  const family = [os.id, ...os.idLike]
  if (family.includes('debian') || family.includes('ubuntu')) return [{ run: ['apt-get', 'update'] }, { run: ['apt-get', 'install', '-y', 'wireguard-tools'] }]
  if (family.includes('fedora') || family.includes('rhel')) return [{ run: ['dnf', 'install', '-y', 'wireguard-tools'] }]
  throw new Error(`Installing wireguard-tools on ${os.id} ${os.versionId} is not supported yet.`)
}
