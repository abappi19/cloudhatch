import { and, eq, lt } from 'drizzle-orm'
import { db } from '@cloudhatch/db'
import { nodes } from '@cloudhatch/db/schema/nodes.schema'
import { issueNodeCertificate } from '@cloudhatch/feature-pki'
import { incus, type IncusTransport } from '@cloudhatch/incus'
import type { AgentFrame, ControlFrame } from '@cloudhatch/protocol'
import { accepts, PROTOCOL } from '@cloudhatch/protocol/version'
import { CALL_TIMEOUT_MS, OFFLINE_AFTER_MS } from '../consts/nodes.const'

/** The side of an agent's websocket the control plane holds. */
export type AgentSocket = { send(data: string): unknown; close(code?: number, reason?: string): unknown }
type Answer = { status: number; body: unknown }
type Connection = { ws: AgentSocket; incusReady: boolean; pending: Map<string, { resolve: (a: Answer) => void; reject: (e: Error) => void }> }

// ponytail: the connections live in this process, so calls reach only agents connected to it. One active
// control plane (plan, Decisions) makes that all of them; a second one needs calls routed between them.
const connected = new Map<string, Connection>()
const send = (ws: AgentSocket, frame: ControlFrame) => ws.send(JSON.stringify(frame))
const touch = (nodeId: string, fields: Partial<typeof nodes.$inferInsert> = {}) =>
  db
    .update(nodes)
    .set({ lastSeenAt: new Date(), ...fields })
    .where(eq(nodes.id, nodeId))
    .returning()

/** What other features run on each heartbeat of a node (apps/api wires them): reading its instances' state, say. */
export const heartbeatListeners: ((nodeId: string) => Promise<unknown>)[] = []

/** What other features run on each Incus lifecycle event a node relays (apps/api wires them). */
export const incusEventListeners: ((nodeId: string, event: unknown) => Promise<unknown>)[] = []

/** Handles one frame from the agent of `nodeId`. */
export async function onFrame(nodeId: string, ws: AgentSocket, frame: AgentFrame) {
  if (frame.type === 'hello') {
    if (!accepts(frame.protocol)) return ws.close(4001, `This control plane speaks agent protocol ${PROTOCOL}; upgrade the node to match.`)
    connected.get(nodeId)?.ws.close(4002, 'Replaced by a newer connection from the same node.')
    connected.set(nodeId, { ws, incusReady: frame.incus === 'ready', pending: new Map() })
    const { type: _, ...facts } = frame // the hello's fields are the node's columns
    const [node] = await touch(nodeId, facts)
    // A draining node stays draining when it reconnects.
    if (node && node.status !== 'draining') await touch(nodeId, { status: 'ready' })
    return send(ws, { type: 'welcome', protocol: PROTOCOL })
  }
  const connection = connected.get(nodeId)
  if (connection?.ws !== ws) return // nothing counts before `hello`, or from a replaced connection
  if (frame.type === 'heartbeat') {
    if (frame.incus) connection.incusReady = frame.incus === 'ready'
    const [node] = await touch(nodeId, {
      ...(frame.diskFreeGb === undefined ? {} : { diskFreeGb: frame.diskFreeGb }),
      ...(frame.incus ? { incus: frame.incus } : {}),
    })
    if (node?.status === 'offline') await touch(nodeId, { status: 'ready' })
    // Not awaited: a slow listener must not hold up the agent's next frames.
    for (const listener of heartbeatListeners) listener(nodeId).catch((e) => console.error(`A heartbeat listener failed for ${nodeId}:`, e))
    return
  }
  if (frame.type === 'event') {
    for (const listener of incusEventListeners) listener(nodeId, frame.event).catch((e) => console.error(`An Incus event listener failed for ${nodeId}:`, e))
    return
  }
  if (frame.type === 'renew') {
    const issued = await issueNodeCertificate(nodeId, frame.csr).catch((error: Error) => error)
    // A removed node's certificates are revoked, so it gets no new one: it is told why, and goes.
    if (issued instanceof Error) return ws.close(4003, issued.message)
    return send(ws, { type: 'certificate', certificate: issued.certificate, ca: issued.ca })
  }
  connection.pending.get(frame.id)?.resolve({ status: frame.status, body: frame.body })
  connection.pending.delete(frame.id)
}

/** The agent's websocket closed: its calls fail, and the node is offline unless draining. */
export async function onClose(nodeId: string, ws: AgentSocket) {
  const connection = connected.get(nodeId)
  if (connection?.ws !== ws) return
  connected.delete(nodeId)
  for (const { reject } of connection.pending.values()) reject(new Error(`Node ${nodeId} disconnected.`))
  await db
    .update(nodes)
    .set({ status: 'offline' })
    .where(and(eq(nodes.id, nodeId), eq(nodes.status, 'ready')))
}

/** Closes node `nodeId`'s agent websocket, telling it why. */
export const disconnect = (nodeId: string, reason: string) => connected.get(nodeId)?.ws.close(4004, reason)

/** Marks ready nodes that have sent nothing for OFFLINE_AFTER_MS as offline. */
export const markSilentOffline = () =>
  db
    .update(nodes)
    .set({ status: 'offline' })
    .where(and(eq(nodes.status, 'ready'), lt(nodes.lastSeenAt, new Date(Date.now() - OFFLINE_AFTER_MS))))

/** Sends one Incus request to the agent of `nodeId` and waits for its answer. */
export function callAgent(nodeId: string, method: string, path: string, body?: unknown): Promise<Answer> {
  const connection = connected.get(nodeId)
  if (!connection) return Promise.reject(new Error(`Node ${nodeId} is not connected.`))
  const id = crypto.randomUUID()
  return new Promise<Answer>((resolve, reject) => {
    const timer = setTimeout(() => {
      connection.pending.delete(id)
      reject(new Error(`Node ${nodeId} didn't answer ${method} ${path} in ${CALL_TIMEOUT_MS / 1000} s.`))
    }, CALL_TIMEOUT_MS)
    const done =
      <T>(fn: (v: T) => void) =>
      (v: T) => {
        clearTimeout(timer)
        fn(v)
      }
    connection.pending.set(id, { resolve: done(resolve), reject: done(reject) })
    send(connection.ws, { type: 'call', id, method, path, body })
  })
}

/** A connected node whose Incus is a set-up cluster member, other than `except`: the way into the cluster. */
export const memberConnected = (except?: string) => [...connected].find(([id, c]) => id !== except && c.incusReady)?.[0]

/**
 * The Incus cluster, in Incus project `project` (plan, Decisions: every node is a member of one Incus
 * cluster). Calls go through `nodeId`'s agent when it is connected and its Incus set up, else through any
 * such node's, since Incus forwards inside the cluster. With `nodeId`, every call is about that member
 * (`target`): its instances and volumes, and creations land on it. Without, networks and other
 * cluster-wide objects.
 */
export function incusFor(project = 'default', nodeId?: string) {
  const transport: IncusTransport = (method, path, body) => {
    const through = nodeId && connected.get(nodeId)?.incusReady ? nodeId : memberConnected()
    if (!through) return Promise.reject(new Error('No node with Incus set up is connected, so Incus can’t be reached.'))
    return callAgent(through, method, path, body)
  }
  return incus({ transport, project, target: nodeId })
}

/** The same as `incusFor(project, nodeId)`. */
export const incusOn = (nodeId: string, project?: string) => incusFor(project, nodeId)
