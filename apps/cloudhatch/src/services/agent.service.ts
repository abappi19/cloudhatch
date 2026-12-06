import { existsSync, statfsSync } from 'node:fs'
import { availableParallelism, totalmem } from 'node:os'
import { unixTransport } from '@cloudhatch/incus'
import { INCUS_SOCKET } from '@cloudhatch/installer/consts/incus'
import { HEARTBEAT_MS, type AgentFrame, type ControlFrame } from '@cloudhatch/protocol'
import { connectAgent } from '@cloudhatch/protocol/connect'
import { HAPROXY_PATH } from '@cloudhatch/protocol/haproxy'
import { INCUS_INIT_PATH } from '@cloudhatch/protocol/incus-init'
import { OVERLAY_PATH } from '@cloudhatch/protocol/overlay'
import { PROTOCOL } from '@cloudhatch/protocol/version'
import { version } from '../../package.json'
import type { NodeConfig } from './config.service'
import { applyHaproxy } from './haproxy.service'
import { incusReadiness, initIncus } from './incus-init.service'
import { applyOverlay, overlayInfo } from './overlay.service'

// Incus's names for the architectures, which the scheduler matches images against.
const ARCH: Record<string, string> = { x64: 'x86_64', arm64: 'aarch64' }
const MAX_RETRY_MS = 30_000

/** The disk Incus keeps its storage on, in GB. */
const disk = () => {
  const fs = statfsSync(existsSync('/var/lib/incus') ? '/var/lib/incus' : '/')
  return { diskGb: Math.floor((fs.blocks * fs.bsize) / 1024 ** 3), diskFreeGb: Math.floor((fs.bavail * fs.bsize) / 1024 ** 3) }
}

const hello = (incus: Awaited<ReturnType<typeof incusReadiness>>): AgentFrame => ({
  type: 'hello',
  protocol: PROTOCOL,
  agentVersion: version,
  arch: ARCH[process.arch] ?? process.arch,
  cpus: availableParallelism(),
  memoryMb: Math.floor(totalmem() / 1024 ** 2),
  kvm: existsSync('/dev/kvm'),
  ...disk(),
  incus,
})

/**
 * The node agent: keeps the websocket to the control plane open (reconnecting with backoff up to 30 s),
 * says hello, sends a heartbeat every HEARTBEAT_MS with the disk and where Incus is, and passes each call
 * to the Incus on `socket`.
 * Incus's lifecycle events on the node are relayed as `event` frames.
 */
export function runAgent({ url, nodeId, secret, key, certificate, ca }: NodeConfig, { socket = INCUS_SOCKET }: { socket?: string } = {}) {
  const local = unixTransport(socket)
  let ws: WebSocket | undefined
  let beat: ReturnType<typeof setInterval> | undefined
  let retry: ReturnType<typeof setTimeout> | undefined
  let delay = 1000
  let stopped = false
  const send = (frame: AgentFrame) => ws?.readyState === WebSocket.OPEN && ws.send(JSON.stringify(frame))

  async function answer(call: Extract<ControlFrame, { type: 'call' }>): Promise<AgentFrame> {
    // The agent passes on Incus calls and nothing else on the machine, except the overlay, setting up Incus, and
    // the edge node's HAProxy.
    if (call.path === OVERLAY_PATH) return { type: 'result', id: call.id, ...(call.method === 'GET' ? overlayInfo() : applyOverlay(call.body)) }
    if (call.method === 'POST' && call.path === INCUS_INIT_PATH) return { type: 'result', id: call.id, ...(await initIncus(call.body, local)) }
    if (call.method === 'PUT' && call.path === HAPROXY_PATH) return { type: 'result', id: call.id, ...applyHaproxy(call.body) }
    if (!call.path.startsWith('/1.0'))
      return { type: 'result', id: call.id, status: 403, body: { type: 'error', error: 'The agent only passes calls to Incus (/1.0).', error_code: 403 } }
    try {
      return { type: 'result', id: call.id, ...(await local(call.method, call.path, call.body)) }
    } catch (error) {
      return {
        type: 'result',
        id: call.id,
        status: 502,
        body: { type: 'error', error: `The agent couldn't reach Incus: ${(error as Error).message}`, error_code: 502 },
      }
    }
  }

  // Incus's lifecycle events on this node, passed on while the control plane's connection is open.
  let events: WebSocket | undefined
  function relayEvents() {
    const mine = new WebSocket(`ws+unix://${socket}:/1.0/events?type=lifecycle&all-projects=true`)
    events = mine
    mine.onmessage = (event) => send({ type: 'event', event: JSON.parse(String(event.data)) })
    // Incus restarted, say: listen again while the control plane is still connected.
    mine.onclose = () => {
      if (events === mine && ws?.readyState === WebSocket.OPEN) setTimeout(() => events === mine && ws?.readyState === WebSocket.OPEN && relayEvents(), delay)
    }
  }

  function connect() {
    ws = connectAgent(url, nodeId, secret, { ca, cert: certificate, key })
    ws.onopen = () => {
      delay = 1000
      incusReadiness(local).then((incus) => send(hello(incus)))
      relayEvents()
      beat = setInterval(async () => send({ type: 'heartbeat', diskFreeGb: disk().diskFreeGb, incus: await incusReadiness(local) }), HEARTBEAT_MS)
    }
    ws.onmessage = (event) => {
      const frame = JSON.parse(String(event.data)) as ControlFrame
      if (frame.type === 'call') answer(frame).then(send)
    }
    ws.onclose = (event) => {
      clearInterval(beat)
      events?.close()
      if (event.reason) console.error(`The control plane closed the connection: ${event.reason}`)
      if (stopped) return
      retry = setTimeout(connect, delay)
      delay = Math.min(delay * 2, MAX_RETRY_MS)
    }
  }
  connect()

  return {
    stop() {
      stopped = true
      clearTimeout(retry)
      events?.close()
      ws?.close()
    },
  }
}
