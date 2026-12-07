import { expect, test } from 'vitest'
import { uplinkConfig } from '../uplink.util'

test("splits the uplink's block between DHCP and OVN's routers", () => {
  expect(uplinkConfig('10.254.254.1/24')).toEqual({
    'ipv4.address': '10.254.254.1/24',
    'ipv4.nat': 'true',
    'ipv6.address': 'none',
    'ipv4.dhcp.ranges': '10.254.254.2-10.254.254.127',
    'ipv4.ovn.ranges': '10.254.254.128-10.254.254.254',
  })
  for (const bad of ['10.254.254.0/24', '10.254.254.5/24', '10.254.254.1', '10.254.254.1/30', 'x/24']) expect(uplinkConfig(bad)).toBeUndefined()
})
