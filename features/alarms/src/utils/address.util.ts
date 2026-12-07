import { BlockList, isIP } from 'node:net'

// Addresses a call to a user's URL must never reach: this machine, the cluster's own networks and the
// metadata service, whatever name points at them.
// Two lists: one BlockList matches IPv4 addresses against its IPv6 rules too (as ::ffff:a.b.c.d).
const v4 = new BlockList()
const v6 = new BlockList()
for (const [net, prefix] of [
  ['0.0.0.0', 8], // "this network"
  ['10.0.0.0', 8], // private
  ['100.64.0.0', 10], // CGNAT
  ['127.0.0.0', 8], // loopback
  ['169.254.0.0', 16], // link-local, with the metadata service at 169.254.169.254
  ['172.16.0.0', 12], // private
  ['192.0.0.0', 24], // IETF protocol assignments
  ['192.168.0.0', 16], // private
  ['198.18.0.0', 15], // benchmarking
  ['224.0.0.0', 4], // multicast
  ['240.0.0.0', 4], // reserved, and broadcast
] as const)
  v4.addSubnet(net, prefix, 'ipv4')
for (const [net, prefix] of [
  ['::', 96], // unspecified, loopback (::1) and IPv4-compatible
  ['::ffff:0:0', 96], // IPv4-mapped: refused whole rather than unwrapped
  ['64:ff9b::', 96], // NAT64, which reaches IPv4 addresses
  ['fc00::', 7], // unique local (ULA)
  ['fe80::', 10], // link-local
  ['ff00::', 8], // multicast
] as const)
  v6.addSubnet(net, prefix, 'ipv6')

/** True for an address a user-given URL may not reach: loopback, private, link-local, CGNAT, multicast, ULA and the like. */
export const isBlockedAddress = (ip: string) => {
  const family = isIP(ip)
  return family === 0 || (family === 4 ? v4.check(ip, 'ipv4') : v6.check(ip, 'ipv6'))
}
