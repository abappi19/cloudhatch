import type { PackageManifest } from '../types/manifest.type'
import manifest from '../../../../vendor/incus/7.7/manifest.json'

/** The Incus cloudhatch installs. Bumping it is a new vendor/incus/<version>/ folder and this import. */
export const INCUS: PackageManifest = manifest

/** Where Incus listens on a node. */
export const INCUS_SOCKET = '/var/lib/incus/unix.socket'
