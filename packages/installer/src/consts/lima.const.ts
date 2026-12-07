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

/** Shown when CLOUDHATCH_LOCAL_BINARY is wrong: how to build the Linux binary a local `serve` puts in the VM. */
export const LOCAL_BUILD_HELP =
  'Build it with `bun run --cwd apps/console build`, then in apps/cloudhatch `bun build --compile --target=bun-linux-arm64 src/main.ts --outfile dist/cloudhatch-linux` (bun-linux-x64 on an Intel Mac).'

/** Installs the binary copied to /tmp as the VM's service (a dev stand-in for the .deb's unit and postinstall). */
export const LOCAL_INSTALL = [
  'install -m 755 /tmp/cloudhatch /usr/local/bin/cloudhatch',
  `printf '[Unit]\\nAfter=network-online.target incus.service\\n[Service]\\nExecStart=/usr/local/bin/cloudhatch serve\\nEnvironment=CLOUDHATCH_DB=/var/lib/cloudhatch/cloudhatch.db\\nStateDirectory=cloudhatch\\nWorkingDirectory=/var/lib/cloudhatch\\nRestart=on-failure\\n[Install]\\nWantedBy=multi-user.target\\n' >/etc/systemd/system/cloudhatch.service`,
  'systemctl daemon-reload',
  'systemctl enable cloudhatch',
  'systemctl restart cloudhatch',
].join(' && ')

/** The private addresses the default VPCs take (10.200.0.0/16 to 10.249.0.0/16), as one route from the Mac to the VM. */
export const VPC_ROUTE = '10.192.0.0/10'
