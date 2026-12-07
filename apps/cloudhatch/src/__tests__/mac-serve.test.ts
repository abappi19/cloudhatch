import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { stripVTControlCharacters as strip } from 'node:util'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type { Run } from '@cloudhatch/installer/mac/lima'
import { macNode } from '@cloudhatch/installer/utils/mac-host'
import { serveCard, serveVm, type ServeVmOptions } from '../services/mac-serve.service'
import { setPlain } from '../utils/tui.util'

let lines: string[] = []
beforeEach(() => {
  setPlain()
  lines = []
  vi.spyOn(console, 'log').mockImplementation((text) => void lines.push(strip(String(text))))
})
afterEach(() => {
  vi.restoreAllMocks()
  setPlain(false)
})
/** The output with each step's time taken out, as the --plain screen prints it. */
const screen = () => lines.join('\n').replace(/\(\d+\.\ds\)/g, '(0.0s)')

const binary = join(mkdtempSync(join(tmpdir(), 'cloudhatch-test-')), 'cloudhatch-linux')
writeFileSync(binary, '')
const node = macNode({ brand: 'Apple M4', arm64: true, macos: '15.1', cpus: 10, memoryGb: 32, freeDiskGb: 500 })
const options = (exec: Run, extra: Partial<ServeVmOptions> = {}): ServeVmOptions => ({
  node,
  size: { cpus: 10, memoryGib: 24, diskGib: 400 },
  port: 8080,
  publicPorts: false,
  version: '0.1.0',
  exec,
  lima: async () => 'limactl',
  ready: async () => true,
  pollMs: 1,
  ...extra,
})
/** A VM that is up, answering what the steps ask; `fail` makes the commands starting with it fail. */
const fakeVm = (fail?: string) => {
  const ran: string[] = []
  const exec: Run = async (argv) => {
    const command = argv.join(' ')
    ran.push(command)
    if (fail && command.includes(fail)) return { code: 1, stdout: '', stderr: `${fail} broke` }
    if (command.includes('list --json')) return { code: 0, stdout: '' }
    if (command.includes('ip -4')) return { code: 0, stdout: '2: lima0 inet 192.168.64.5/24 scope global lima0\n' }
    if (command.startsWith('route -n get')) return { code: 0, stdout: 'gateway: 192.168.64.5\n' }
    if (command.includes('setup-token')) return { code: 0, stdout: 'tok123\n' }
    return { code: 0, stdout: '' }
  }
  return { exec, ran }
}

test('a local build serves in order: the VM, the copy, each component, the route, the service, then the wait', async () => {
  const { exec, ran } = fakeVm()
  const done = await serveVm(options(exec, { local: binary }))
  expect(done).toMatchObject({ token: 'tok123', failed: 0 })
  serveCard({ url: 'http://localhost:8080', ...done!, took: '90s', local: true })
  expect(screen().replace(/Data: .*/, "Data: <the VM's folder>")).toMatchInlineSnapshot(`
    "Setting up cloudhatch on this Mac (Apple M4 on macOS 15.1: VMs and containers)
    Your cloud runs inside a Debian 13 Linux VM on this Mac. It takes 10 CPUs and 24 GiB of memory, and its 400 GiB disk grows only as it fills.
    The first run downloads the VM image and takes a few minutes. Press Ctrl-C at any time; it stops the VM too.
    ✓ 1. Check this Mac (0.0s)
    ✓ 2. Install Lima, which runs the VM (0.0s)
    ✓ 3. Start the VM (Debian 13) (0.0s)
    ✓ 4. Copy cloudhatch into the VM (0.0s)
    ✓ 5. Incus: runs the virtual machines and containers (0.0s)
    ✓ 6. WireGuard tools: links the nodes of a cluster (0.0s)
    ✓ 7. qemu-img: converts imported VM disks (0.0s)
    ✓ 8. Object store (SeaweedFS): stores the S3 buckets (0.0s)
    ✓ 9. DNS (PowerDNS): answers for your DNS zones (0.0s)
    ✓ 10. Edge (HAProxy): takes public traffic for load balancers and sites (0.0s)
    ✓ 11. Metrics (VictoriaMetrics): keeps the numbers behind charts and alarms (0.0s)
    ✓ 12. Logs (VictoriaLogs): keeps the logs you search (0.0s)
    ✓ 13. Let this Mac reach instances (adds a network route) (0.0s)
    ✓ 14. Start the cloudhatch service (0.0s)
    ✓ 15. Wait for the console at http://localhost:8080 (0.0s)
    cloudhatch is running
    Console: http://localhost:8080
    Setup token: tok123
      It proves you own this machine. The console asks for it once.
    Instances: reachable from this Mac at their private addresses
    SSH: ssh -i <key file> <user>@<instance private IP>
    Data: <the VM's folder>
    Stop: Ctrl-C stops the VM too; \`cloudhatch stop\` does it from another terminal
    Next: bun run dev:setup-token
    Next: bun run dev:vendors
    Next: bun run dev:stop
    Docs: https://github.com/abappi19/cloudhatch
    Done in 90s"
  `)
  const at = (text: string) => ran.findIndex((c) => c.includes(text))
  expect(at('copy')).toBeLessThan(at('prepare-node incus'))
  expect(at('prepare-node logs')).toBeLessThan(at('systemctl restart cloudhatch'))
  expect(ran.some((c) => c.includes('install.sh'))).toBe(false)
})

test('a component that fails shows why and the rest still install', async () => {
  const { exec, ran } = fakeVm('prepare-node wireguard')
  const done = await serveVm(options(exec, { local: binary }))
  expect(done).toMatchObject({ failed: 1 })
  const out = screen()
  expect(out).toMatch(/✗ \d+\. WireGuard tools: links the nodes of a cluster/)
  expect(out).toContain('prepare-node wireguard broke')
  expect(ran.some((c) => c.includes('prepare-node qemu-img'))).toBe(true)
  expect(ran.some((c) => c.includes('systemctl restart cloudhatch'))).toBe(true)
})

test('a console that never answers fails the wait with the service log, and returns nothing', async () => {
  const { exec } = fakeVm()
  const done = await serveVm(options(exec, { ready: async () => false, waitMs: 5 }))
  expect(done).toBeUndefined()
  expect(screen()).toContain("The console didn't answer within 0 seconds")
})

test('a release installs cloudhatch from the release and leaves the components to its service', async () => {
  const { exec, ran } = fakeVm()
  const done = await serveVm(options(exec))
  expect(done).toMatchObject({ token: undefined })
  expect(ran.some((c) => c.includes('install.sh'))).toBe(true)
  expect(ran.some((c) => c.includes('prepare-node'))).toBe(false)
  serveCard({ url: 'http://localhost:8080', route: 'ok', failed: 0, took: '9s', local: false })
  expect(screen()).toContain('Next: cloudhatch setup-token')
})
