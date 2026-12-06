import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, expect, test } from 'vitest'
import { INCUS } from '../../consts/incus.const'
import { parseOsRelease } from '../../utils/os-release.util'
import { atLeast, checkIncusVersion, fetchChecked, incusInitStep, incusInstallSteps, runSteps } from '../incus-install.service'

test('on Debian and Ubuntu it adds the pinned repo after checking its key, then installs', () => {
  const steps = incusInstallSteps(parseOsRelease('ID=ubuntu\nVERSION_ID="24.04"\n'))
  expect(steps[0]).toEqual({ download: INCUS.apt.key.url, sha256: INCUS.apt.key.sha256, to: '/etc/apt/keyrings/zabbly.asc' })
  expect(steps[1]).toMatchObject({ content: expect.stringContaining('Suites: noble\n') })
  expect(steps[2]).toMatchObject({ content: expect.stringContaining(`Pin: version ${INCUS.apt.pin}\n`) })
  expect(steps.slice(3)).toEqual([{ run: ['apt-get', 'update'] }, { run: ['apt-get', 'install', '-y', 'incus'] }])
})

test("on Fedora it installs the distro's package, and elsewhere it refuses", () => {
  expect(incusInstallSteps(parseOsRelease('ID=fedora\nVERSION_ID=43\n'), INCUS, undefined, 'systemd')).toEqual([
    { run: ['dnf', 'install', '-y', 'incus'] },
    { run: ['systemctl', 'enable', '--now', 'incus'] },
  ])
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

const server = Bun.serve({ port: 0, fetch: () => new Response('key material') })
afterAll(() => server.stop(true))

test('a download is used only when its checksum matches', async () => {
  const url = `http://localhost:${server.port}/key.asc`
  const good = new Bun.CryptoHasher('sha256').update('key material').digest('hex')
  expect(new TextDecoder().decode(await fetchChecked(url, good))).toBe('key material')
  await expect(fetchChecked(url, '0'.repeat(64))).rejects.toThrow('Not installing it.')
})

test('on a Debian or Ubuntu derivative such as Linux Mint 21 or LMDE 7 it uses the base release’s suite', () => {
  const mint = parseOsRelease(
    'NAME="Linux Mint"\nVERSION="21.3 (Virginia)"\nID=linuxmint\nID_LIKE="ubuntu debian"\nVERSION_ID="21.3"\nVERSION_CODENAME=virginia\nUBUNTU_CODENAME=jammy\n',
  )
  expect(incusInstallSteps(mint)[1]).toMatchObject({ content: expect.stringContaining('Suites: jammy\n') })
  const lmde = parseOsRelease('ID=linuxmint\nID_LIKE=debian\nVERSION_ID=7\nVERSION_CODENAME=gigi\nDEBIAN_CODENAME=trixie\n')
  expect(incusInstallSteps(lmde)[1]).toMatchObject({ content: expect.stringContaining('Suites: trixie\n') })
  // A base release the manifest doesn't cover is refused by name.
  expect(() => incusInstallSteps(parseOsRelease('ID=linuxmint\nID_LIKE=ubuntu\nVERSION_ID=20\nUBUNTU_CODENAME=focal\n'))).toThrow(
    'Installing incus on linuxmint-20 is not supported yet.',
  )
})

test('an Incus already installed is used when it is the minimum version or newer', () => {
  expect([atLeast('6.0.3', '6.0'), atLeast('6.0', '6.0'), atLeast('7.7', '6.0'), atLeast('5.21.2', '6.0'), atLeast('6', '6.1')]).toEqual([
    true,
    true,
    true,
    false,
    false,
  ])
  expect(() => checkIncusVersion('6.0.3')).not.toThrow()
  expect(() => checkIncusVersion('5.21')).toThrow(`cloudhatch needs Incus ${INCUS.minimum} or newer, and this machine has 5.21.`)
  expect(() => checkIncusVersion(undefined)).toThrow('could not read')
})

test('a step waits while another package manager run holds the lock, then runs; other failures stop at once', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'cloudhatch-lock-'))
  // Fails twice the way apt does while apt-daily holds its lock, then succeeds.
  const apt = [
    'sh',
    '-c',
    `n=$(cat ${dir}/n 2>/dev/null || echo 0); echo $((n+1)) > ${dir}/n; [ $n -ge 2 ] || { echo "E: Could not get lock /var/lib/apt/lists/lock" >&2; exit 100; }`,
  ]
  await runSteps([{ run: apt }], { retryMs: 10 })
  expect(readFileSync(join(dir, 'n'), 'utf8').trim()).toBe('3')
  await expect(runSteps([{ run: ['sh', '-c', 'echo "E: Could not get lock" >&2; exit 100'] }], { lockWaitMs: 50, retryMs: 10 })).rejects.toThrow(
    'exit code 100',
  )
  await expect(runSteps([{ run: ['sh', '-c', 'echo nope >&2; exit 2'] }], { retryMs: 10 })).rejects.toThrow('nope')
})
