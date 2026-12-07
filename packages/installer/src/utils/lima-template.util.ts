import { GUEST_PORT } from '../consts/lima.const'
import type { MacNode, VmSize } from './mac-host.util'

/**
 * The Lima template of the node's VM: Debian 13 (Lima's own pinned image) on Apple's Virtualization.framework
 * (on a Linux host, QEMU on KVM),
 * nested virtualisation where the chip has it, no folders shared from the Mac, and the console's port
 * forwarded to `port` on this Mac only. With `publicPorts`, the VM's 80 and 443 (the load balancers and
 * sites) are on the Mac's 80 and 443 for the network too: macOS lets any user bind ports below 1024 on all
 * addresses, so it needs no sudo (Linux only where net.ipv4.ip_unprivileged_port_start allows). JSON is YAML, so it's written as JSON.
 */
export const limaTemplate = (node: MacNode, size: VmSize, port: number, publicPorts = false) => ({
  minimumLimaVersion: '2.0.0',
  base: ['template:_images/debian-13'],
  vmType: node.qemu ? 'qemu' : 'vz',
  arch: node.arch,
  cpus: size.cpus,
  memory: `${size.memoryGib}GiB`,
  disk: `${size.diskGib}GiB`,
  // Lima sets this only for vz; QEMU on KVM passes the host CPU (with its virtualisation) through by default.
  ...(node.qemu ? {} : { nestedVirtualization: node.nested }),
  mounts: [],
  // vz only: a second interface (lima0) the Mac can reach, which is how it gets to the instances' private addresses.
  ...(node.qemu ? {} : { networks: [{ vzNAT: true }] }),
  containerd: { system: false, user: false },
  // Only this machine reaches the console.
  portForwards: [
    { guestPort: GUEST_PORT, hostIP: '127.0.0.1', hostPort: port },
    ...(publicPorts ? [80, 443].map((p) => ({ guestPort: p, hostIP: '0.0.0.0', hostPort: p })) : []),
  ],
})
