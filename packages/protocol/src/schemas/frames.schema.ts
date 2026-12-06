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
  kvm: t.Boolean(), // can run VMs: Incus lists the qemu driver
  kvmReason: t.Optional(t.String()), // why not, when it can't
  diskGb: t.Integer(), // the disk under Incus's storage
  diskFreeGb: t.Integer(),
  incus: t.UnionEnum(incusStates),
})

/** Agent → control plane, every HEARTBEAT_MS. */
export const Heartbeat = t.Object({
  type: t.Literal('heartbeat'),
  kvm: t.Optional(t.Boolean()),
  kvmReason: t.Optional(t.String()),
  diskFreeGb: t.Optional(t.Integer()),
  incus: t.Optional(t.UnionEnum(incusStates)),
})

/** Agent → control plane: the answer to the `call` with the same `id`. */
export const Result = t.Object({
  type: t.Literal('result'),
  id: t.String(),
  status: t.Integer(), // the HTTP status Incus answered with, or 502 when the agent couldn't reach it
  body: t.Unknown(),
  streamed: t.Optional(t.Boolean()), // the body follows as `chunk` frames and an `end`
})

/** Control plane → agent: accepted, on this protocol. */
export const Welcome = t.Object({ type: t.Literal('welcome'), protocol: t.Integer(), version: t.Optional(t.String()) })

/**
 * Control plane → agent, during a rolling upgrade after the control plane's own: run `cloudhatch upgrade` to
 * `version`. An agent refuses a version newer than its control plane's.
 */
export const Upgrade = t.Object({ type: t.Literal('upgrade'), version: t.String() })

/** Control plane → agent: one request for the node's Incus, answered by a `result`. */
export const Call = t.Object({
  type: t.Literal('call'),
  id: t.String(),
  method: t.String(),
  path: t.String(), // always under /1.0
  body: t.Optional(t.Unknown()),
  upload: t.Optional(t.Boolean()), // the body follows as `chunk` frames and an `end`, instead of in `body`
  stream: t.Optional(t.Boolean()), // answer a raw (not JSON) body as `chunk` frames
})

/**
 * Either way: one piece of a streamed body (a file, exec output, an image or backup export), base64, and
 * the end of it, with the error when it broke off. They carry the id of the call they belong to.
 */
export const Chunk = t.Object({ type: t.Literal('chunk'), id: t.String(), data: t.String() })
export const End = t.Object({ type: t.Literal('end'), id: t.String(), error: t.Optional(t.String()) })

/** The most raw bytes in one `chunk` frame. */
export const CHUNK_BYTES = 256 * 1024

/** Agent → control plane: one Incus lifecycle event from the node (an instance started, a volume was made), as Incus sent it. */
export const IncusEvent = t.Object({ type: t.Literal('event'), event: t.Unknown() })

/** Agent → control plane: a request for a new certificate (its new key stays on the node), sent before the current one runs out. */
export const Renew = t.Object({ type: t.Literal('renew'), csr: t.String({ maxLength: 8192 }) })

/** Control plane → agent: the certificate the internal CA signed for that request, which the agent uses from its next connection. */
export const Certificate = t.Object({ type: t.Literal('certificate'), certificate: t.String(), ca: t.String() })

export const AgentFrame = t.Union([Hello, Heartbeat, Result, IncusEvent, Renew, Chunk, End])
export const ControlFrame = t.Union([Welcome, Call, Certificate, Chunk, End, Upgrade])
export type AgentFrame = typeof AgentFrame.static
export type ControlFrame = typeof ControlFrame.static

/** How often the agent sends a heartbeat; three missed and the node is offline. */
export const HEARTBEAT_MS = 15_000

/** The fingerprint a join token pins the cluster's internal CA by: the SHA-256 of its certificate's PEM, hex. */
export const caFingerprint = (caPem: string) => new Bun.CryptoHasher('sha256').update(caPem.trim()).digest('hex')

/**
 * A join token carries what a new node needs to join safely with nothing else: the control plane's join
 * listener (an https URL), the fingerprint of its internal CA, and the one-time secret.
 * `<base64url of the URL>.<CA fingerprint>.<secret>`.
 */
export const joinToken = {
  encode: (url: string, fingerprint: string, secret: string) => `${Buffer.from(url).toString('base64url')}.${fingerprint}.${secret}`,
  decode(token: string) {
    const [url, fingerprint, secret] = token.trim().split('.')
    if (!url || !fingerprint || !secret) throw new Error('That is not a cloudhatch join token.')
    return { url: Buffer.from(url, 'base64url').toString(), fingerprint, secret }
  },
}
