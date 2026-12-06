import { timingSafeEqual } from 'node:crypto'
import { and, eq, gt, isNull } from 'drizzle-orm'
import { db } from '@cloudhatch/db'
import { nodes } from '@cloudhatch/db/schema/nodes.schema'
import { joinToken } from '@cloudhatch/protocol'
import { JOIN_TOKEN_TTL_MS } from '../consts/nodes.const'
import { joinTokens } from '../db/nodes.schema'

const sha256 = (text: string) => new Bun.CryptoHasher('sha256').update(text).digest('hex')
const secret = () => Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url')

type Role = (typeof nodes.$inferSelect)['roles'][number]

/** Makes a one-time join token for the control plane at `url`. The token is shown once; only its hash is kept. */
export async function createJoinToken(url: string, createdBy: string, roles: Role[] = ['compute']) {
  const value = secret()
  const expiresAt = new Date(Date.now() + JOIN_TOKEN_TTL_MS)
  await db.insert(joinTokens).values({ secretHash: sha256(value), roles, createdBy, expiresAt })
  return { token: joinToken.encode(url, value), roles, expiresAt }
}

export class JoinRefused extends Error {
  constructor(
    message: string,
    readonly status: 401 | 409,
  ) {
    super(message)
  }
}

/**
 * Uses a join token's secret: the token is spent in the same UPDATE that checks it, so two machines can't
 * join with one. Returns the new node's ID and its secret, which only the agent keeps.
 */
export async function join(tokenSecret: string, name: string) {
  const now = new Date()
  const [used] = await db
    .update(joinTokens)
    .set({ usedAt: now })
    .where(and(eq(joinTokens.secretHash, sha256(tokenSecret)), isNull(joinTokens.usedAt), gt(joinTokens.expiresAt, now)))
    .returning()
  if (!used) throw new JoinRefused('The join token is wrong, used or expired. Make a new one in the console.', 401)
  const nodeSecret = secret()
  const [node] = await db
    .insert(nodes)
    .values({ name, roles: used.roles, secretHash: sha256(nodeSecret) })
    .onConflictDoNothing()
    .returning()
  if (!node) throw new JoinRefused(`A node named ${name} is already in the cluster.`, 409)
  await db.update(joinTokens).set({ usedBy: node.id }).where(eq(joinTokens.id, used.id))
  return { nodeId: node.id, secret: nodeSecret }
}

/**
 * Registers the machine the control plane runs on as a node, for its own agent, with a new secret each
 * start: the secret lives only in this process, so nothing is written to disk.
 */
export async function registerLocalNode(name: string, roles: Role[]) {
  const nodeSecret = secret()
  const values = { roles, secretHash: sha256(nodeSecret) }
  const [node] = await db
    .insert(nodes)
    .values({ name, ...values })
    .onConflictDoUpdate({ target: nodes.name, set: values })
    .returning()
  return { nodeId: node!.id, secret: nodeSecret }
}

/** The node an agent's `Authorization: Bearer <node ID>.<secret>` belongs to, or undefined. */
export async function authenticateNode(authorization: string | undefined) {
  const [, nodeId, given] = authorization?.match(/^Bearer ([^.]+)\.(.+)$/) ?? []
  if (!nodeId || !given) return undefined
  const [node] = await db.select().from(nodes).where(eq(nodes.id, nodeId))
  if (!node?.secretHash) return undefined
  return timingSafeEqual(Buffer.from(sha256(given)), Buffer.from(node.secretHash)) ? node : undefined
}
