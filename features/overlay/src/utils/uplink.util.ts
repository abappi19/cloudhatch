import { formatIp, parseIp } from '@cloudhatch/feature-vpcs'

/**
 * The config of the UPLINK bridge OVN networks route out through, from its gateway address and prefix
 * (`10.254.254.1/24`): NAT to the node's default route, DHCP on the first half of the block, and the
 * second half for OVN's routers. Undefined when the value isn't such an address.
 */
export function uplinkConfig(address: string) {
  const [ip, prefixText] = address.split('/')
  const gateway = parseIp(ip ?? '')
  const prefix = Number(prefixText)
  if (gateway === undefined || !Number.isInteger(prefix) || prefix < 16 || prefix > 28) return undefined
  const size = 2 ** (32 - prefix)
  const base = gateway - (gateway % size)
  if (gateway !== base + 1) return undefined
  const range = (from: number, to: number) => `${formatIp(from)}-${formatIp(to)}`
  return {
    'ipv4.address': address,
    'ipv4.nat': 'true',
    'ipv6.address': 'none',
    'ipv4.dhcp.ranges': range(base + 2, base + size / 2 - 1),
    'ipv4.ovn.ranges': range(base + size / 2, base + size - 2),
  }
}
