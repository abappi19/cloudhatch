import { and, eq } from 'drizzle-orm'
import { db } from '@cloudhatch/db'
import type { Authenticate } from '@cloudhatch/core/middlewares/guard'
import { SESSION_COOKIE } from '../../consts/auth.const'
import { tokens, users } from '../../db/iam.schema'
import { hashToken } from '../../utils/secret.util'

/** Signs in by an API token (`Authorization: Bearer cht_…`) or the console's session cookie. */
export const authenticateToken: Authenticate = async (request) => {
  const bearer = request.headers.get('authorization')?.match(/^Bearer (cht_.+)$/)?.[1]
  const cookie = new Bun.CookieMap(request.headers.get('cookie') ?? '').get(SESSION_COOKIE)
  const token = bearer ?? cookie
  if (!token) return undefined
  const kind = bearer ? 'api' : 'session'
  const [row] = await db
    .select({ id: tokens.id, expiresAt: tokens.expiresAt, userId: users.id, admin: users.admin })
    .from(tokens)
    .innerJoin(users, eq(users.id, tokens.userId))
    .where(and(eq(tokens.hash, hashToken(token)), eq(tokens.kind, kind)))
  if (!row || (row.expiresAt && row.expiresAt.getTime() <= Date.now())) return undefined
  return { kind: 'user', id: row.userId, admin: row.admin, via: bearer ? 'token' : 'session', credentialId: row.id }
}
