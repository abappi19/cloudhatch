import { afterAll, expect, test } from 'vitest'
import { INCUS } from '../../consts/incus.const'
import { parseOsRelease } from '../../utils/os-release.util'
import { privateAddress } from '../../utils/private-address.util'
import { fetchChecked, incusInitStep, incusInstallSteps } from '../incus-install.service'

test('on Debian and Ubuntu it adds the pinned repo after checking its key, then installs', () => {
  const steps = incusInstallSteps(parseOsRelease('ID=ubuntu\nVERSION_ID="24.04"\n'))
  expect(steps[0]).toEqual({ download: INCUS.apt.key.url, sha256: INCUS.apt.key.sha256, to: '/etc/apt/keyrings/zabbly.asc' })
  expect(steps[1]).toMatchObject({ content: expect.stringContaining('Suites: noble\n') })
  expect(steps[2]).toMatchObject({ content: expect.stringContaining(`Pin: version ${INCUS.apt.pin}\n`) })
  expect(steps.slice(3)).toEqual([{ run: ['apt-get', 'update'] }, { run: ['apt-get', 'install', '-y', 'incus'] }])
})

test("on Fedora it installs the distro's package, and elsewhere it refuses", () => {
  expect(incusInstallSteps(parseOsRelease('ID=fedora\nVERSION_ID=43\n'))).toEqual([{ run: ['dnf', 'install', '-y', 'incus'] }])
  expect(() => incusInstallSteps(parseOsRelease('ID=debian\nVERSION_ID=11\n'))).toThrow('Installing incus on debian-11 is not supported yet.')
})

test('the first node starts the Incus cluster on its private address, with the pool, bridge and profile', () => {
  const step = incusInitStep('zfs', { name: 'node-1', address: '10.0.0.5', bootstrap: true })
  expect(step).toMatchObject({ run: ['incus', 'admin', 'init', '--preseed'] })
  const seed = JSON.parse('stdin' in step ? step.stdin! : '')
  expect(seed.config).toEqual({ 'core.https_address': '10.0.0.5:8443' })
  expect(seed.cluster).toEqual({ enabled: true, server_name: 'node-1' })
  expect(seed.storage_pools).toEqual([{ name: 'default', driver: 'zfs', config: { size: '50GiB' } }])
  expect(seed.profiles[0].devices.eth0).toEqual({ type: 'nic', name: 'eth0', network: 'incusbr0' })
})

test('a later node joins the cluster with its token, giving only its pool size', () => {
  const step = incusInitStep('lvm', { name: 'node-2', address: '10.0.0.6', token: 'abc' })
  expect(JSON.parse('stdin' in step ? step.stdin! : '')).toEqual({
    cluster: {
      enabled: true,
      server_name: 'node-2',
      server_address: '10.0.0.6:8443',
      cluster_token: 'abc',
      member_config: [{ entity: 'storage-pool', name: 'default', key: 'size', value: '50GiB' }],
    },
  })
})

test('Incus listens on a private address, never a public one by default', () => {
  const nic = (address: string, internal = false) => ({ address, family: 'IPv4', internal })
  expect(privateAddress(undefined, { lo: [nic('127.0.0.1', true)], eth0: [nic('203.0.113.7')], eth1: [nic('192.168.1.20')] })).toBe('192.168.1.20')
  expect(privateAddress(undefined, { wg0: [nic('100.64.0.3')] })).toBe('100.64.0.3')
  expect(privateAddress('10.9.9.9', {})).toBe('10.9.9.9')
  expect(() => privateAddress(undefined, { eth0: [nic('203.0.113.7')] })).toThrow('CLOUDHATCH_NODE_ADDRESS')
})

const server = Bun.serve({ port: 0, fetch: () => new Response('key material') })
afterAll(() => server.stop(true))

test('a download is used only when its checksum matches', async () => {
  const url = `http://localhost:${server.port}/key.asc`
  const good = new Bun.CryptoHasher('sha256').update('key material').digest('hex')
  expect(new TextDecoder().decode(await fetchChecked(url, good))).toBe('key material')
  await expect(fetchChecked(url, '0'.repeat(64))).rejects.toThrow('Not installing it.')
})
