import type { ArchiveManifest } from '../types/archive-manifest.type'
import manifest from '../../../../vendor/lima/2.3.0/manifest.json'

/** The Lima that runs the node's VM on a Mac. Bumping it is a new vendor/lima/<version>/ folder and this import. */
export const LIMA: ArchiveManifest = manifest

/** The Lima VM that is this Mac's node. */
export const VM_NAME = 'cloudhatch'

/** The port cloudhatch listens on inside the VM (its CLOUDHATCH_PORT default). */
export const GUEST_PORT = 8080

/** The install script the VM runs to install the Linux cloudhatch. ponytail: the raw file on main until the install domain is decided (plan M9). */
export const INSTALL_SCRIPT = 'https://raw.githubusercontent.com/abappi19/cloudhatch/main/packaging/install.sh'
