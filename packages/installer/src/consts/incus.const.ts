import type { PackageManifest } from '../types/manifest.type'
import manifest from '../../../../vendor/incus/7.7/manifest.json'

/** The Incus cloudhatch installs. Bumping it is a new vendor/incus/<version>/ folder and this import. */
export const INCUS: PackageManifest = manifest

/**
 * Where Incus listens on a node. CLOUDHATCH_INCUS_SOCKET points it elsewhere, such as at
 * @cloudhatch/fake-incus for the end-to-end tests (read by name here, as a package below core's env).
 */
export const INCUS_SOCKET = process.env.CLOUDHATCH_INCUS_SOCKET || '/var/lib/incus/unix.socket'
