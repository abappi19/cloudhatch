import { nativeInstall, type PackageNames } from '../utils/package-manager.util'
import type { OsRelease } from '../utils/os-release.util'
import type { InstallStep } from './incus-install.service'

/** The package with `qemu-img` under each package manager. */
export const QEMU_IMG: PackageNames = {
  apt: ['qemu-utils'],
  dnf: ['qemu-img'],
  pacman: ['qemu-img'],
  zypper: ['qemu-tools'],
  apk: ['qemu-img'],
  emerge: ['app-emulation/qemu'],
}

/**
 * The steps that install `qemu-img`, which converts imported VM disks (@cloudhatch/disk-import), none when
 * it is already there. Throws for a distro with no package for it.
 */
export function qemuImgInstallSteps(os: OsRelease, installed = Bun.which('qemu-img') !== null, which?: (bin: string) => string | null): InstallStep[] {
  return installed ? [] : nativeInstall(os, 'qemu-img', QEMU_IMG, which)
}
