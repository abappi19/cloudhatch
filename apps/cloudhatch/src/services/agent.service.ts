import { existsSync, statfsSync } from 'node:fs'
import { availableParallelism, totalmem } from 'node:os'
import { unixTransport } from '@cloudhatch/incus'
import { INCUS_SOCKET } from '@cloudhatch/installer/consts/incus'
import { HEARTBEAT_MS, type AgentFrame, type ControlFrame } from '@cloudhatch/protocol'
import { COMPILED } from '@cloudhatch/db/path'
import { connectAgent } from '@cloudhatch/protocol/connect'
import { receiveChunks, sendChunks } from '@cloudhatch/protocol/stream'
import { certificateExpires, newNodeKey, RENEW_BEFORE_MS } from '@cloudhatch/protocol/node-key'
import { HAPROXY_PATH } from '@cloudhatch/protocol/haproxy'
import { IMAGE_IMPORT_PATH } from '@cloudhatch/protocol/image-import'
import { INCUS_INIT_PATH } from '@cloudhatch/protocol/incus-init'
import { OVERLAY_PATH } from '@cloudhatch/protocol/overlay'
import { OVN_PATH } from '@cloudhatch/protocol/ovn'
import { PROTOCOL } from '@cloudhatch/protocol/version'
import { version } from '../../package.json'
import type { NodeConfig } from './config.service'
import { applyHaproxy } from './haproxy.service'
import { imageImport } from './image-import.service'
import { incusReadiness, initIncus, vmSupport } from './incus-init.service'
import { applyOverlay, overlayInfo } from './overlay.service'
import { applyOvn } from './ovn.service'

// Incus's names for the architectures, which the scheduler matches images against.
const ARCH: Record<string, string> = { x64: 'x86_64', arm64: 'aarch64' }
const MAX_RETRY_MS = 30_000

/** The disk Incus keeps its storage on, in GB. */
const disk = () => {
  const fs = statfsSync(existsSync('/var/lib/incus') ? '/var/lib/incus' : '/')
  return { diskGb: Math.floor((fs.blocks * fs.bsize) / 1024 ** 3), diskFreeGb: Math.floor((fs.bavail * fs.bsize) / 1024 ** 3) }
}

const hello = (incus: Awaited<ReturnType<typeof incusReadiness>>, vms: Awaited<ReturnType<typeof vmSupport>>): AgentFrame => ({
  type: 'hello',
  protocol: PROTOCOL,
  agentVersion: version,
  arch: ARCH[process.arch] ?? process.arch,
  cpus: availableParallelism(),
  memoryMb: Math.floor(totalmem() / 1024 ** 2),
  ...vms,
  ...disk(),
  incus,
})

/**
 * The node agent: keeps the websocket to the control plane open (reconnecting with backoff up to 30 s),
 * says hello, sends a heartbeat every HEARTBEAT_MS with the disk and where Incus is, and passes each call
 * to the Incus on `socket`.
 * Incus's lifecycle events on the node are relayed as `event` frames. Before its certificate runs out it
 * asks for a new one, uses it from the next connection, and hands it to `onRenewed` to keep.
 */
export function runAgent(config: NodeConfig, { socket = INCUS_SOCKET, onRenewed }: { socket?: string; onRenewed?: (config: NodeConfig) => void } = {}) {
  const { url, nodeId, secret } = config
  let { key, certificate, ca } = config
  let renewing: string | undefined // the key whose certificate request is out
  const local = unixTransport(socket)
  let ws: WebSocket | undefined
  let beat: ReturnType<typeof setInterval> | undefined
  let retry: ReturnType<typeof setTimeout> | undefined
  let delay = 1000
  let stopped = false
  let opened = false // since the last failure was logged, so a control plane out of reach is said once
  let unreachable = false
  const send = (frame: AgentFrame) => ws?.readyState === WebSocket.OPEN && ws.send(JSON.stringify(frame))

  // Bodies arriving from the control plane as `chunk` frames, by call id.
  const uploads = new Map<string, ReturnType<typeof receiveChunks>>()

  async function answer(call: Extract<ControlFrame, { type: 'call' }>): Promise<AgentFrame | undefined> {
    // The agent passes on Incus calls and nothing else on the machine, except the overlay, setting up Incus, and
    // the edge node's HAProxy, and importing VM disks.
    if (call.method === 'PUT' && call.path === OVN_PATH) return { type: 'result', id: call.id, ...(await applyOvn(call.body)) }
    if (call.path === OVERLAY_PATH) return { type: 'result', id: call.id, ...(call.method === 'GET' ? overlayInfo() : applyOverlay(call.body)) }
    if (call.method === 'POST' && call.path === INCUS_INIT_PATH) return { type: 'result', id: call.id, ...(await initIncus(call.body, local)) }
    if (call.method === 'PUT' && call.path === HAPROXY_PATH) return { type: 'result', id: call.id, ...applyHaproxy(call.body) }
    if (call.path.startsWith(IMAGE_IMPORT_PATH)) return { type: 'result', id: call.id, ...imageImport(call.method, call.path, call.body, socket) }
    if (!call.path.startsWith('/1.0'))
      return { type: 'result', id: call.id, status: 403, body: { type: 'error', error: 'The agent only passes calls to Incus (/1.0).', error_code: 403 } }
    try {
      const body = call.upload ? uploads.get(call.id)?.stream : call.body
      const answered = await local(call.method, call.path, body, { stream: call.stream })
      if (!(answered.body instanceof ReadableStream)) return { type: 'result', id: call.id, ...answered }
      // A raw answer goes back as it is read, never whole in memory.
      send({ type: 'result', id: call.id, status: answered.status, body: null, streamed: true })
      await sendChunks(call.id, answered.body, send, () => ws?.bufferedAmount ?? 0)
      return undefined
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

  // Asks for a new certificate when this one runs out within RENEW_BEFORE_MS, once per key.
  async function renewIfDue() {
    if (renewing || certificateExpires(certificate).getTime() - Date.now() > RENEW_BEFORE_MS) return
    const next = await newNodeKey(nodeId)
    renewing = next.key
    send({ type: 'renew', csr: next.csr })
  }

  // The control plane's version, from `welcome`: no node runs ahead of it.
  let controlVersion: string | undefined
  function upgrade(to: string) {
    if (!controlVersion || Bun.semver.order(to, controlVersion) > 0)
      return console.error(`Refusing to upgrade to ${to}, past the control plane's ${controlVersion ?? 'unknown version'}.`)
    console.log(`Upgrading this node to ${to}, as the control plane asked.`)
    // The compiled binary runs itself; from source, Bun runs this entry point again.
    const self = COMPILED ? [process.execPath] : [process.execPath, process.argv[1]!]
    Bun.spawn([...self, 'upgrade', '--to', to, '--yes'], { stdout: 'inherit', stderr: 'inherit' })
  }

  function connect() {
    ws = connectAgent(url, nodeId, secret, { ca, cert: certificate, key })
    ws.onopen = () => {
      delay = 1000
      opened = true
      console.log(`Node ${nodeId}'s agent is connected to the control plane at ${url}.`)
      unreachable = false
      // A request left unanswered by the last connection is asked again; nothing counts before `hello`.
      renewing = undefined
      Promise.all([incusReadiness(local), vmSupport(local)]).then(([incus, vms]) => {
        send(hello(incus, vms))
        renewIfDue()
      })
      relayEvents()
      beat = setInterval(async () => {
        send({ type: 'heartbeat', diskFreeGb: disk().diskFreeGb, incus: await incusReadiness(local), ...(await vmSupport(local)) })
        renewIfDue()
      }, HEARTBEAT_MS)
    }
    ws.onmessage = (event) => {
      const frame = JSON.parse(String(event.data)) as ControlFrame
      if (frame.type === 'chunk' || frame.type === 'end') {
        uploads.get(frame.id)?.push(frame)
        if (frame.type === 'end') uploads.delete(frame.id)
      }
      // Registered before the call's first `chunk` can arrive.
      if (frame.type === 'call' && frame.upload) uploads.set(frame.id, receiveChunks())
      if (frame.type === 'call')
        answer(frame)
          // A call that throws (HAProxy's files without root, `wg` missing) is answered with the error; the
          // agent and its other calls carry on.
          .catch((error: Error): AgentFrame => {
            console.error(`Answering ${frame.method} ${frame.path} failed: ${error.message}`)
            return { type: 'result', id: frame.id, status: 500, body: { type: 'error', error: error.message, error_code: 500 } }
          })
          .then((result) => result && send(result))
      if (frame.type === 'welcome') controlVersion = frame.version
      if (frame.type === 'upgrade') upgrade(frame.version)
      if (frame.type === 'certificate' && renewing) {
        // From the next connection on, which the server's check of the old one doesn't care about.
        ;({ certificate, ca } = frame)
        key = renewing
        renewing = undefined
        onRenewed?.({ ...config, key, certificate, ca })
      }
    }
    ws.onclose = (event) => {
      clearInterval(beat)
      events?.close()
      // A connection that never opened is said once, until one opens: it is retried every few seconds.
      if (!opened && !unreachable) {
        unreachable = true
        console.error(`This node's agent can't reach the control plane at ${url}; it keeps trying. ${event.reason || `Close code ${event.code}.`}`)
      } else if (opened && event.reason) console.error(`The control plane closed the connection: ${event.reason}`)
      opened = false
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
