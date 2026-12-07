import { expect, test } from 'vitest'
import { aclRules, checkRule } from '../acl.util'

test('turns security group rules into Incus ACL rules', () => {
  expect(
    aclRules(
      [
        { protocol: 'tcp', ports: '22', cidrBlock: '203.0.113.0/24', description: 'ssh' },
        { protocol: 'icmp', cidrBlock: '0.0.0.0/0' },
      ],
      'ingress',
    ),
  ).toEqual([
    { action: 'allow', state: 'enabled', source: '203.0.113.0/24', protocol: 'tcp', destination_port: '22', description: 'ssh' },
    { action: 'allow', state: 'enabled', source: '', protocol: 'icmp4' },
  ])
  expect(aclRules([{ protocol: 'all', cidrBlock: '0.0.0.0/0' }], 'egress')).toEqual([{ action: 'allow', state: 'enabled', destination: '' }])
})

test('refuses bad addresses and ports', () => {
  expect(checkRule({ protocol: 'tcp', ports: '8000-8100', cidrBlock: '10.0.0.5' })).toBeUndefined()
  expect(checkRule({ protocol: 'tcp', cidrBlock: 'anywhere' })).toMatch('not an IPv4')
  expect(checkRule({ protocol: 'icmp', ports: '1', cidrBlock: '0.0.0.0/0' })).toMatch('tcp and udp rules only')
  for (const ports of ['0', '65536', '90-80', '1-2-3', 'http']) expect(checkRule({ protocol: 'udp', ports, cidrBlock: '0.0.0.0/0' })).toMatch('not a port')
})
