import type { AclRule } from '@cloudhatch/incus'
import type { SecurityGroupRule } from '../types/security-group.type'
import { parseCidr, parseIp } from './cidr.util'

/** Why a rule is wrong, or undefined when it is fine. */
export function checkRule({ protocol, ports, cidrBlock }: SecurityGroupRule) {
  if (!parseCidr(cidrBlock) && parseIp(cidrBlock) === undefined) return `${cidrBlock} is not an IPv4 address or CIDR block.`
  if (ports === undefined) return undefined
  if (protocol !== 'tcp' && protocol !== 'udp') return 'Ports apply to tcp and udp rules only.'
  const [from, to = from, ...rest] = ports.split('-').map(Number)
  const port = (n: number | undefined) => Number.isInteger(n) && n! >= 1 && n! <= 65535
  if (rest.length || !port(from) || !port(to) || from! > to!) return `${ports} is not a port or a range such as 8000-8100.`
  return undefined
}

/**
 * A security group's rules as an Incus network ACL's (https://linuxcontainers.org/incus/docs/main/howto/network_acls/).
 * Every rule allows; what no rule allows is rejected, as Incus does for a NIC with ACLs.
 */
export function aclRules(rules: SecurityGroupRule[], direction: 'ingress' | 'egress'): AclRule[] {
  return rules.map(({ protocol, ports, cidrBlock, description }) => ({
    action: 'allow' as const,
    state: 'enabled' as const,
    [direction === 'ingress' ? 'source' : 'destination']: cidrBlock === '0.0.0.0/0' ? '' : cidrBlock,
    ...(protocol === 'all' ? {} : { protocol: protocol === 'icmp' ? 'icmp4' : protocol }),
    ...(ports ? { destination_port: ports } : {}),
    ...(description ? { description } : {}),
  }))
}
