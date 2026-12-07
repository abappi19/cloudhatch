import { nativeInstall, type PackageNames } from '../utils/package-manager.util'
import type { OsRelease } from '../utils/os-release.util'
import type { InstallStep } from './incus-install.service'

/** wireguard-tools (vendor/wireguard-tools) under each package manager. */
export const WIREGUARD: PackageNames = {
  apt: ['wireguard-tools'],
  dnf: ['wireguard-tools'],
  pacman: ['wireguard-tools'],
  zypper: ['wireguard-tools'],
  apk: ['wireguard-tools'],
  xbps: ['wireguard-tools'],
  emerge: ['net-vpn/wireguard-tools'],
}

/**
 * The steps that install `wg` and `wg-quick` for the node overlay, none when `wg` is already there. A Mac
 * runs this inside its Lima VM. Throws for a distro with no package manager cloudhatch knows.
 */
export function wireguardInstallSteps(os: OsRelease, installed = Bun.which('wg') !== null, which?: (bin: string) => string | null): InstallStep[] {
  return installed ? [] : nativeInstall(os, 'wireguard-tools', WIREGUARD, which)
}
