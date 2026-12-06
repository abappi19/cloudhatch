import { timingSafeEqual } from 'node:crypto'
import { Elysia } from 'elysia'
import { env } from '../consts/env.const'

/** The only paths open without a token. Everything else, including any new route, needs one. */
export const isOpen = (method: string, path: string) => method === 'GET' && (path === '/health' || path === '/openapi' || path.startsWith('/openapi/'))

const sha256 = (text: string) => new Bun.CryptoHasher('sha256').update(text).digest()
const admin = sha256(env.CLOUDHATCH_ADMIN_TOKEN)

/** Who is calling. Only the admin token exists so far; users, sessions and access keys come in M8. */
export type Principal = { kind: 'admin'; id: 'admin' }

// The one guard. It runs before every route mounted after it, so a route is private unless `isOpen` lists
// it. Handlers get `principal`. Comparing hashes keeps the comparison constant-time whatever the length.
export const guard = new Elysia({ name: 'guard' }).derive({ as: 'scoped' }, ({ request, headers, status }) => {
  if (isOpen(request.method, new URL(request.url).pathname)) return { principal: null }
  const token = headers.authorization?.match(/^Bearer (.+)$/)?.[1]
  if (token && timingSafeEqual(sha256(token), admin)) return { principal: { kind: 'admin', id: 'admin' } as Principal }
  return status(401)
})
