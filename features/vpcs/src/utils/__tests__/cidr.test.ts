import { expect, test } from 'vitest'
import { checkCidr, contains, formatIp, gateway, overlaps, parseCidr, parseIp } from '../cidr.util'

const c = (text: string) => parseCidr(text)!

test('parses addresses and blocks, refusing bad ones', () => {
  expect(parseIp('10.0.1.2')).toBe(167772418)
  expect(formatIp(167772418)).toBe('10.0.1.2')
  expect(formatIp(parseIp('255.255.255.255')!)).toBe('255.255.255.255')
  for (const bad of ['10.0.1', '10.0.1.256', '10.0.1.a', '', '1.2.3.4.5']) expect(parseIp(bad)).toBeUndefined()
  expect(parseCidr('10.0.0.0/16')).toEqual({ base: 167772160, prefix: 16 })
  for (const bad of ['10.0.0.1/16', '10.0.0.0', '10.0.0.0/33', '10.0.0.0/16/1', '10.0.0.0/x']) expect(parseCidr(bad)).toBeUndefined()
})

test('contains and overlaps', () => {
  expect(contains(c('10.0.0.0/16'), c('10.0.255.0/24'))).toBe(true)
  expect(contains(c('10.0.0.0/16'), c('10.1.0.0/24'))).toBe(false)
  expect(contains(c('10.0.0.0/24'), c('10.0.0.0/16'))).toBe(false)
  expect(overlaps(c('10.0.0.0/16'), c('10.0.4.0/24'))).toBe(true)
  expect(overlaps(c('10.0.0.0/24'), c('10.0.1.0/24'))).toBe(false)
  expect(overlaps(c('10.0.1.0/24'), c('10.0.0.0/24'))).toBe(false)
})

test('checks VPC and subnet blocks: private, /16 to /28', () => {
  expect(checkCidr('172.16.0.0/16')).toEqual(c('172.16.0.0/16'))
  expect(checkCidr('192.168.10.0/28')).toEqual(c('192.168.10.0/28'))
  expect(checkCidr('10.0.0.0/8')).toMatch('between /16 and /28')
  expect(checkCidr('10.0.0.0/29')).toMatch('between /16 and /28')
  expect(checkCidr('8.8.0.0/16')).toMatch('private range')
  expect(checkCidr('172.32.0.0/16')).toMatch('private range')
  expect(checkCidr('10.0.0.1/16')).toMatch('not a CIDR block')
  expect(gateway(c('10.0.1.0/24'))).toBe('10.0.1.1/24')
})
