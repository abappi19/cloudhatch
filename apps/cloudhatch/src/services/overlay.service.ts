import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { networkInterfaces } from 'node:os'
import { dirname } from 'node:path'
import { isOverlayConfig, OVERLAY_PORT, type OverlayConfig } from '@cloudhatch/protocol/overlay'

/** Runs a command, with `input` on its stdin, and returns whether it exited 0 and what it printed. */
export type Run = (cmd: string[], input?: string) => { ok: boolean; output: string }

const exec: Run = (cmd, input) => {
  if (!Bun.which(cmd[0]!)) return { ok: false, output: `${cmd[0]} is not installed on this node.` }
  const proc = Bun.spawnSync(cmd, { stdin: input === undefined ? 'ignore' : Buffer.from(input), stdout: 'pipe', stderr: 'pipe' })
  return { ok: proc.exitCode === 0, output: `${proc.stdout.toString()}${proc.stderr.toString()}`.trim() }
}

type Paths = { keyFile?: string; confFile?: string; run?: Run }
const KEY_FILE = '/etc/cloudhatch/wireguard.key'
const CONF_FILE = '/etc/wireguard/wg0.conf'

// The interfaces Incus, OVN and the overlay make on the node: never an address another node should dial.
const VIRTUAL = /^(lo|wg|ch|incus|veth|tap|br-int|ovs|genev)/

const error = (status: number, message: string) => ({ status, body: { type: 'error', error: message, error_code: status } })

/** `GET /cloudhatch/overlay`: the node's WireGuard public key, made on first use, and its IPv4 addresses. */
export function overlayInfo({ keyFile = KEY_FILE, run = exec }: Paths = {}) {
  if (!existsSync(keyFile)) {
    const made = run(['wg', 'genkey'])
    if (!made.ok) return error(500, `Making the WireGuard key failed (is wireguard-tools installed?): ${made.output}`)
    mkdirSync(dirname(keyFile), { recursive: true })
    writeFileSync(keyFile, `${made.output}\n`, { mode: 0o600 })
  }
  const publicKey = run(['wg', 'pubkey'], readFileSync(keyFile, 'utf8'))
  if (!publicKey.ok) return error(500, `Reading the WireGuard public key failed: ${publicKey.output}`)
  const addresses = Object.entries(networkInterfaces())
    .filter(([name]) => !VIRTUAL.test(name))
    .flatMap(([, list]) => (list ?? []).filter((a) => a.family === 'IPv4' && !a.internal).map((a) => a.address))
  return { status: 200, body: { publicKey: publicKey.output, addresses } }
}

const render = (key: string, { address, peers }: OverlayConfig) =>
  [
    `[Interface]\nPrivateKey = ${key}\nAddress = ${address}\nListenPort = ${OVERLAY_PORT}\n`,
    ...peers.map(
      (p) =>
        `[Peer]\nPublicKey = ${p.publicKey}\nAllowedIPs = ${p.allowedIps.join(', ')}\n` +
        (p.endpoint ? `Endpoint = ${p.endpoint}\n` : '') +
        (p.keepalive ? `PersistentKeepalive = ${p.keepalive}\n` : ''),
    ),
  ].join('\n')

/**
 * `PUT /cloudhatch/overlay`: writes `wg0.conf` and brings `wg0` up, or, when it is up, applies the peers
 * without dropping the tunnels (`wg syncconf`). Turns on IPv4 forwarding, which the hub needs.
 */
export function applyOverlay(body: unknown, { keyFile = KEY_FILE, confFile = CONF_FILE, run = exec }: Paths = {}) {
  if (!isOverlayConfig(body)) return error(400, 'The body is not an overlay config.')
  if (!existsSync(keyFile)) return error(409, 'The node has no WireGuard key yet; read GET /cloudhatch/overlay first.')
  mkdirSync(dirname(confFile), { recursive: true })
  writeFileSync(confFile, render(readFileSync(keyFile, 'utf8').trim(), body), { mode: 0o600 })
  run(['sysctl', '-w', 'net.ipv4.ip_forward=1'])
  let result: ReturnType<Run>
  if (run(['ip', 'link', 'show', 'wg0']).ok) {
    const stripped = run(['wg-quick', 'strip', confFile])
    result = stripped.ok ? run(['wg', 'syncconf', 'wg0', '/dev/stdin'], stripped.output) : stripped
  } else result = run(['wg-quick', 'up', confFile])
  return result.ok
    ? { status: 200, body: { type: 'sync', status: 'Success', status_code: 200, metadata: null } }
    : error(500, `Applying the overlay failed: ${result.output}`)
}
