import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { limaTemplate } from '../../utils/lima-template.util'
import { LINUX_HEADROOM, linuxNode, macNode, vmSize, type MacFacts } from '../../utils/mac-host.util'
import { macFacts, installLocal, routeVpcs, startSteps, vmSetupToken, vmStatus, type Run } from '../mac/lima.service'

const mac = (brand: string, macos = '15.1', arm64 = true): MacFacts => ({ brand, arm64, macos, cpus: 10, memoryGb: 32, freeDiskGb: 500 })

/** A fake `run` answering each command from `answers` (keyed by the command's start), recording what ran. */
const fakeRun = (answers: Record<string, string>) => {
  const ran: string[][] = []
  const exec: Run = async (argv) => {
    ran.push(argv)
    const key = Object.keys(answers).find((k) => argv.join(' ').startsWith(k))
    return key === undefined ? { code: 1, stdout: '' } : { code: 0, stdout: answers[key] }
  }
  return { exec, ran }
}

test('reads the chip and macOS from sysctl and sw_vers', async () => {
  const { exec } = fakeRun({ 'sysctl -n machdep.cpu.brand_string': 'Apple M3 Pro\n', 'sysctl -n hw.optional.arm64': '1\n', sw_vers: '15.1\n' })
  expect(await macFacts(exec)).toMatchObject({ brand: 'Apple M3 Pro', arm64: true, macos: '15.1' })
  // On an Intel Mac hw.optional.arm64 doesn't exist.
  const intel = fakeRun({ 'sysctl -n machdep.cpu.brand_string': 'Intel(R) Core(TM) i9\n', sw_vers: '14.6\n' })
  expect(await macFacts(intel.exec)).toMatchObject({ arm64: false, macos: '14.6' })
})

test('M3 or newer on macOS 15 or newer gets a full node; other Macs run containers only', () => {
  expect(macNode(mac('Apple M3 Pro'))).toMatchObject({ arch: 'aarch64', nested: true })
  expect(macNode(mac('Apple M4'))).toMatchObject({ nested: true })
  expect(macNode(mac('Apple M2 Max'))).toMatchObject({ nested: false, detail: expect.stringContaining('M3 or newer') })
  expect(macNode(mac('Apple M3', '14.6'))).toMatchObject({ nested: false, detail: expect.stringContaining('macOS 15') })
  expect(macNode(mac('Intel(R) Core(TM) i9', '15.1', false))).toMatchObject({ arch: 'x86_64', nested: false })
  // Under Rosetta the brand can be unknown: no nested virtualisation then.
  expect(macNode(mac('VirtualApple @ 2.50GHz processor'))).toMatchObject({ arch: 'aarch64', nested: false })
})

test('the VM size comes from the flags, else from as much of the Mac as it can spare', () => {
  expect(vmSize(mac('Apple M3'), {})).toEqual({ cpus: 10, memoryGib: 24, diskGib: 400 })
  // 4 GiB of headroom below 16 GiB; never under 2 GiB; a 100 GiB disk at least.
  expect(vmSize({ ...mac('Apple M1'), cpus: 8, memoryGb: 8, freeDiskGb: 50 }, {})).toEqual({ cpus: 8, memoryGib: 4, diskGib: 100 })
  expect(vmSize({ ...mac('Apple M1'), memoryGb: 4 }, {}).memoryGib).toBe(2)
  expect(vmSize(mac('Apple M3'), { cpus: '8', memory: '24', disk: '200' })).toEqual({ cpus: 8, memoryGib: 24, diskGib: 200 })
  expect(() => vmSize(mac('Apple M3'), { cpus: 'many' })).toThrow('--cpus must be a whole number above 0.')
})

test('on a Linux host the VM takes every CPU and the memory less max(2 GiB, 10%), on KVM with the host CPU', () => {
  const linux = { arm64: false, cpus: 16, memoryGb: 64, freeDiskGb: 1000, kvm: true }
  expect(vmSize(linux, {}, LINUX_HEADROOM)).toEqual({ cpus: 16, memoryGib: 57, diskGib: 800 })
  expect(vmSize({ ...linux, memoryGb: 8 }, {}, LINUX_HEADROOM).memoryGib).toBe(6)
  expect(vmSize(linux, { memory: '32' }, LINUX_HEADROOM).memoryGib).toBe(32)
  const node = linuxNode(linux)
  expect(node).toMatchObject({ arch: 'x86_64', nested: true, qemu: true })
  const template = limaTemplate(node, vmSize(linux, {}, LINUX_HEADROOM), 8080)
  expect(template).toMatchObject({ vmType: 'qemu', cpus: 16, memory: '57GiB' })
  expect(template).not.toHaveProperty('nestedVirtualization')
  expect(linuxNode({ ...linux, kvm: false })).toMatchObject({ nested: false, detail: expect.stringContaining('emulated') })
})

test('the template runs Debian 13 on vz with nested virtualisation where the chip has it and forwards the console', () => {
  const template = limaTemplate(macNode(mac('Apple M3')), { cpus: 4, memoryGib: 8, diskGib: 100 }, 9090, true)
  expect(template).toMatchObject({
    base: ['template:_images/debian-13'],
    vmType: 'vz',
    arch: 'aarch64',
    cpus: 4,
    memory: '8GiB',
    disk: '100GiB',
    nestedVirtualization: true,
    mounts: [],
    portForwards: [
      { guestPort: 8080, hostIP: '127.0.0.1', hostPort: 9090 },
      { guestPort: 80, hostIP: '0.0.0.0', hostPort: 80 },
      { guestPort: 443, hostIP: '0.0.0.0', hostPort: 443 },
    ],
  })
  expect(limaTemplate(macNode(mac('Apple M1')), { cpus: 2, memoryGib: 4, diskGib: 100 }, 8080).nestedVirtualization).toBe(false)
  // Without --public everything stays on this Mac.
  expect(limaTemplate(macNode(mac('Apple M1')), { cpus: 2, memoryGib: 4, diskGib: 100 }, 8080).portForwards).toEqual([
    { guestPort: 8080, hostIP: '127.0.0.1', hostPort: 8080 },
  ])
})

test('the VM is created when missing, started when stopped, and left alone when running', async () => {
  const list = '{"name":"other","status":"Running"}\n{"name":"cloudhatch","status":"Stopped"}\n'
  expect(await vmStatus('limactl', fakeRun({ 'limactl list --json': list }).exec)).toBe('Stopped')
  expect(await vmStatus('limactl', fakeRun({ 'limactl list --json': '' }).exec)).toBe('missing')
  expect(startSteps('missing', 'limactl', '/tmp/t.yaml')).toEqual([['limactl', 'start', '--name=cloudhatch', '--tty=false', '/tmp/t.yaml']])
  expect(startSteps('Stopped', 'limactl', '')).toEqual([['limactl', 'start', '--tty=false', 'cloudhatch']])
  expect(startSteps('Running', 'limactl', '')).toEqual([])
  expect(() => startSteps('Broken', 'limactl', '')).toThrow('The cloudhatch VM is Broken.')
})

test('a local build is copied into the VM, its components installed, and then started as the service, without install.sh', async () => {
  const binary = join(mkdtempSync(join(tmpdir(), 'cloudhatch-test-')), 'cloudhatch-linux')
  writeFileSync(binary, '')
  const { exec, ran } = fakeRun({ lima: '' })
  await installLocal('lima', binary, exec)
  const commands = ran.map((argv) => argv.join(' '))
  expect(commands[0]).toBe(`lima copy ${binary} cloudhatch:/tmp/cloudhatch`)
  expect(commands[1]).toContain('systemctl enable cloudhatch')
  expect(commands[1]).not.toContain('restart')
  // The node's components go in before the service starts, so the two don't wait on apt's lock for each other.
  expect(commands[2]).toContain('sudo cloudhatch prepare-node')
  expect(commands[3]).toContain('sudo systemctl restart cloudhatch')
  expect(commands.join('\n')).not.toContain('install.sh')
  await expect(installLocal('lima', '/nope', exec)).rejects.toThrow('bun build --compile')
})

test('the VM gives its setup token, and nothing once setup is done', async () => {
  const { exec, ran } = fakeRun({ 'lima shell': 'abc123\n' })
  expect(await vmSetupToken('lima', exec)).toBe('abc123')
  expect(ran[0]).toEqual(['lima', 'shell', '--workdir', '/', 'cloudhatch', 'sudo', 'cloudhatch', 'setup-token'])
  expect(await vmSetupToken('lima', fakeRun({ 'lima shell': 'Setup is already done.\n' }).exec)).toBeUndefined()
})

test('the VM gets a Mac-reachable network on vz only, and serve routes the VPC range to it once', async () => {
  expect(limaTemplate(macNode(mac('Apple M3')), { cpus: 4, memoryGib: 8, diskGib: 100 }, 8080).networks).toEqual([{ vzNAT: true }])
  const linux = { arm64: false, cpus: 16, memoryGb: 64, freeDiskGb: 500, kvm: true }
  expect(limaTemplate(linuxNode(linux), vmSize(linux, {}, LINUX_HEADROOM), 8080).networks).toBeUndefined()
  const vm = { 'lima shell': '2: lima0    inet 192.168.64.5/24 brd 192.168.64.255 scope global lima0\n' }
  const added = fakeRun({ ...vm, 'route -n get': 'gateway: 192.168.105.1\n', 'sudo route -n add -net 10.192.0.0/10 192.168.64.5': '' })
  expect(await routeVpcs('lima', added.exec)).toContain('are now reachable from this Mac through the VM at 192.168.64.5')
  expect(added.ran.at(-1)).toEqual(['sudo', 'route', '-n', 'add', '-net', '10.192.0.0/10', '192.168.64.5'])
  // Already routed: nothing runs. Not allowed to add it: the command is printed. No lima0: say to make the VM again.
  const done = fakeRun({ ...vm, 'route -n get': 'gateway: 192.168.64.5\n' })
  expect(await routeVpcs('lima', done.exec)).toContain('are reachable from this Mac')
  expect(done.ran.some((a) => a[0] === 'sudo')).toBe(false)
  expect(await routeVpcs('lima', fakeRun({ ...vm, 'route -n get': '' }).exec)).toContain('run: sudo route -n add -net 10.192.0.0/10 192.168.64.5')
  expect(await routeVpcs('lima', fakeRun({ 'lima shell': '' }).exec)).toContain('no Mac-reachable address')
})
