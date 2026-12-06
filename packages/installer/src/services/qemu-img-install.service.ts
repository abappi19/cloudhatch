import type { OsRelease } from '../utils/os-release.util'
import type { InstallStep } from './incus-install.service'

/**
 * The steps that install `qemu-img`, which converts imported VM disks (@cloudhatch/disk-import), none when
 * it is already there: qemu-utils on Debian and Ubuntu, qemu-img on Fedora. Throws for a distro that is
 * neither apt nor dnf based.
 */
export function qemuImgInstallSteps(os: OsRelease, installed = Bun.which('qemu-img') !== null): InstallStep[] {
  if (installed) return []
  const family = [os.id, ...os.idLike]
  if (family.includes('debian') || family.includes('ubuntu')) return [{ run: ['apt-get', 'update'] }, { run: ['apt-get', 'install', '-y', 'qemu-utils'] }]
  if (family.includes('fedora') || family.includes('rhel')) return [{ run: ['dnf', 'install', '-y', 'qemu-img'] }]
  throw new Error(`Installing qemu-img on ${os.id} ${os.versionId} is not supported yet.`)
}
