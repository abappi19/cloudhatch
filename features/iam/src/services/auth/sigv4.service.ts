import { timingSafeEqual } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { db } from '@cloudhatch/db'
import type { Authenticate } from '@cloudhatch/core/middlewares/guard'
import { SIGV4_SKEW_MS } from '../../consts/auth.const'
import { accessKeys, users } from '../../db/iam.schema'
import { parseSigV4, sha256Hex, sigV4Signature } from '../../utils/sigv4.util'
import { unseal } from '../seal.service'

// Signatures already used, until they fall out of the clock window, so a captured request can't be sent again.
// ponytail: in memory, one control-plane process; move to the database when the control plane runs on several nodes.
const seen = new Map<string, number>()

// The guard runs after Elysia has read the body, so a signed request's body is copied as it arrives.
const bodies = new WeakMap<Request, Promise<ArrayBuffer>>()
export const keepSignedBody = ({ request }: { request: Request }) => {
  if (request.headers.get('authorization')?.startsWith('AWS4-HMAC-SHA256 ')) bodies.set(request, request.clone().arrayBuffer())
}

/** Signs in by an access key: a request signed with AWS SigV4, as the AWS SDKs and CLI sign it. */
export const authenticateSigV4: Authenticate = async (request) => {
  const auth = parseSigV4(request.headers.get('authorization') ?? '')
  const amzDate = request.headers.get('x-amz-date') ?? ''
  const m = amzDate.match(/^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z$/)
  if (!auth || !m || amzDate.slice(0, 8) !== auth.date) return undefined
  if (!auth.signedHeaders.includes('host') || !auth.signedHeaders.includes('x-amz-date')) return undefined
  const signedAt = Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!, +m[4]!, +m[5]!, +m[6]!)
  const now = Date.now()
  if (Math.abs(now - signedAt) > SIGV4_SKEW_MS) return undefined

  const [key] = await db
    .select({ secret: accessKeys.secret, userId: users.id, admin: users.admin })
    .from(accessKeys)
    .innerJoin(users, eq(users.id, accessKeys.userId))
    .where(eq(accessKeys.id, auth.keyId))
  if (!key) return undefined

  const url = new URL(request.url)
  const body = new Uint8Array((await bodies.get(request)) ?? new ArrayBuffer(0))
  const expected = sigV4Signature(
    {
      method: request.method,
      path: url.pathname,
      query: url.search.slice(1),
      header: (name) => request.headers.get(name) ?? (name === 'host' ? url.host : undefined),
      payloadHash: sha256Hex(body),
      amzDate,
    },
    auth,
    unseal(key.secret),
  )
  if (!timingSafeEqual(Buffer.from(expected), Buffer.from(auth.signature))) return undefined

  for (const [signature, until] of seen) if (until < now) seen.delete(signature)
  if (seen.has(auth.signature)) return undefined
  seen.set(auth.signature, signedAt + SIGV4_SKEW_MS)
  return { kind: 'user', id: key.userId, admin: key.admin, via: 'key', credentialId: auth.keyId }
}
