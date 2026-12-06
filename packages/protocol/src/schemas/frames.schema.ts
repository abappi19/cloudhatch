import { t } from 'elysia'
import { incusStates } from './incus-init.schema'

// The agent dials out to the control plane's `/v1/agent/connect` (works through NAT) with
// `Authorization: Bearer <node ID>.<node secret>` and keeps the websocket open. Every frame is one JSON
// object with a `type`. The agent says `hello` first; the control plane answers `welcome` or closes.

/** Agent → control plane, first: who it is and what the machine has. */
export const Hello = t.Object({
  type: t.Literal('hello'),
  protocol: t.Integer(),
  agentVersion: t.String(),
  arch: t.String(), // in Incus's names: x86_64, aarch64
  cpus: t.Integer(),
  memoryMb: t.Integer(),
  kvm: t.Boolean(),
  diskGb: t.Integer(), // the disk under Incus's storage
  diskFreeGb: t.Integer(),
  incus: t.UnionEnum(incusStates),
})

/** Agent → control plane, every HEARTBEAT_MS. */
export const Heartbeat = t.Object({ type: t.Literal('heartbeat'), diskFreeGb: t.Optional(t.Integer()), incus: t.Optional(t.UnionEnum(incusStates)) })

/** Agent → control plane: the answer to the `call` with the same `id`. */
export const Result = t.Object({
  type: t.Literal('result'),
  id: t.String(),
  status: t.Integer(), // the HTTP status Incus answered with, or 502 when the agent couldn't reach it
  body: t.Unknown(),
})

/** Control plane → agent: accepted, on this protocol. */
export const Welcome = t.Object({ type: t.Literal('welcome'), protocol: t.Integer() })

/** Control plane → agent: one request for the node's Incus, answered by a `result`. */
export const Call = t.Object({
  type: t.Literal('call'),
  id: t.String(),
  method: t.String(),
  path: t.String(), // always under /1.0
  body: t.Optional(t.Unknown()),
})

/** Agent → control plane: one Incus lifecycle event from the node (an instance started, a volume was made), as Incus sent it. */
export const IncusEvent = t.Object({ type: t.Literal('event'), event: t.Unknown() })

export const AgentFrame = t.Union([Hello, Heartbeat, Result, IncusEvent])
export const ControlFrame = t.Union([Welcome, Call])
export type AgentFrame = typeof AgentFrame.static
export type ControlFrame = typeof ControlFrame.static

/** How often the agent sends a heartbeat; three missed and the node is offline. */
export const HEARTBEAT_MS = 15_000

/**
 * A join token carries the control plane's URL with the one-time secret, so joining needs only the token:
 * `<base64url of the URL>.<secret>`.
 */
export const joinToken = {
  encode: (url: string, secret: string) => `${Buffer.from(url).toString('base64url')}.${secret}`,
  decode(token: string) {
    const [url, secret] = token.split('.')
    if (!url || !secret) throw new Error('That is not a cloudhatch join token.')
    return { url: Buffer.from(url, 'base64url').toString(), secret }
  },
}
