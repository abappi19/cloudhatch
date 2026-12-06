import { GUEST_PORT } from '../consts/lima.const'
import type { MacNode, VmSize } from './mac-host.util'

/**
 * The Lima template of the node's VM: Debian 13 (Lima's own pinned image) on Apple's Virtualization.framework,
 * nested virtualisation where the chip has it, no folders shared from the Mac, and the console's port
 * forwarded to `port` on the Mac. JSON is YAML, so it's written as JSON.
 */
export const limaTemplate = (node: MacNode, size: VmSize, port: number) => ({
  minimumLimaVersion: '2.0.0',
  base: ['template:_images/debian-13'],
  vmType: 'vz',
  arch: node.arch,
  cpus: size.cpus,
  memory: `${size.memoryGib}GiB`,
  disk: `${size.diskGib}GiB`,
  nestedVirtualization: node.nested,
  mounts: [],
  containerd: { system: false, user: false },
  // Only this Mac reaches the console.
  portForwards: [{ guestPort: GUEST_PORT, hostIP: '127.0.0.1', hostPort: port }],
})
