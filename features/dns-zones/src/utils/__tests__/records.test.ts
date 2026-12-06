import { expect, test } from 'vitest'
import { checkRecord, checkZoneName, fqdn } from '../records.util'

test('zone and record names', () => {
  expect(checkZoneName('example.com')).toBeUndefined()
  for (const bad of ['com', 'Example.com', 'example.com.', '-a.com', 'a..com', 'a b.com']) expect(checkZoneName(bad)).toMatch('not a domain')
  expect(fqdn('@', 'example.com')).toBe('example.com.')
  expect(fqdn('www', 'example.com')).toBe('www.example.com.')
  expect(fqdn('*.dev', 'example.com')).toBe('*.dev.example.com.')
  expect(fqdn('_sip._tcp', 'example.com')).toBe('_sip._tcp.example.com.')
  for (const bad of ['a.*', 'WWW', 'a b', 'x\ny', '']) expect(fqdn(bad, 'example.com')).toBeUndefined()
})

test('turns values into PowerDNS contents, refusing bad ones', () => {
  expect(checkRecord('A', 'www', ['192.0.2.1', '192.0.2.2'])).toEqual(['192.0.2.1', '192.0.2.2'])
  expect(checkRecord('AAAA', 'www', ['2001:db8::1'])).toEqual(['2001:db8::1'])
  expect(checkRecord('CNAME', 'www', ['lb.example.net'])).toEqual(['lb.example.net.'])
  expect(checkRecord('MX', '@', ['10 mail.example.com.'])).toEqual(['10 mail.example.com.'])
  expect(checkRecord('SRV', '_sip._tcp', ['10 5 5060 sip.example.com'])).toEqual(['10 5 5060 sip.example.com.'])
  expect(checkRecord('CAA', '@', ['0 issue "letsencrypt.org"'])).toEqual(['0 issue "letsencrypt.org"'])
  expect(checkRecord('TXT', '@', ['v=spf1 -all', 'say "hi"'])).toEqual(['"v=spf1 -all"', '"say \\"hi\\""'])
  expect(checkRecord('TXT', '@', ['x'.repeat(300)])).toEqual([`"${'x'.repeat(255)}" "${'x'.repeat(45)}"`])
  expect(checkRecord('NS', 'sub', ['ns1.example.net'])).toEqual(['ns1.example.net.'])

  expect(checkRecord('A', 'www', ['2001:db8::1'])).toMatch('not a valid A')
  expect(checkRecord('CNAME', '@', ['x.example.com'])).toMatch('apex')
  expect(checkRecord('CNAME', 'www', ['a.com', 'b.com'])).toMatch('one value')
  expect(checkRecord('MX', '@', ['mail.example.com'])).toMatch('not a valid MX')
  expect(checkRecord('SRV', '@', ['10 5 99999 a.com'])).toMatch('not a valid SRV')
  expect(checkRecord('CAA', '@', ['0 bogus "x"'])).toMatch('not a valid CAA')
  expect(checkRecord('A', 'www', [])).toMatch('at least one')
})
