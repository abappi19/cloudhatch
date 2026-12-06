import { timingSafeEqual } from 'node:crypto'
import { Elysia } from 'elysia'
import { env } from '../consts/env.const'

/**
 * `METHOD /path` pairs a feature opens to callers without a token, such as signing in or the first-run
 * setup. One ending in `/*` opens every path under it (`GET /.well-known/acme-challenge/*`).
 */
export const openRoutes = new Set<string>()

const openUnder = (route: string) => [...openRoutes].some((open) => open.endsWith('/*') && route.startsWith(open.slice(0, -1)))

/** The only paths open without a token. Everything else, including any new route, needs one. */
export const isOpen = (method: string, path: string) =>
  openRoutes.has(`${method} ${path}`) ||
  openUnder(`${method} ${path}`) ||
  (method === 'GET' && (path === '/health' || path === '/openapi' || path.startsWith('/openapi/')))

const sha256 = (text: string) => new Bun.CryptoHasher('sha256').update(text).digest()
const admin = env.CLOUDHATCH_ADMIN_TOKEN ? sha256(env.CLOUDHATCH_ADMIN_TOKEN) : undefined

/**
 * Who is calling: the admin token from the environment, or a user signed in through a session cookie, an
 * API token or an access key (features/iam). `admin` is a cluster admin, who may do anything.
 */
export type Principal = (
  | { kind: 'admin'; id: 'admin' }
  | { kind: 'user'; id: string; admin: boolean; via: 'session' | 'token' | 'key'; credentialId: string }
) &
  Client

/** Where the request came from, kept on its principal so the activity log can record it. */
export type Client = { ip?: string; userAgent?: string }

/** Whether the caller is a cluster admin: the admin token, or a user marked admin. */
export const isClusterAdmin = (principal: Principal | null) => principal?.kind === 'admin' || (principal?.kind === 'user' && principal.admin)

/** A sign-in method: the caller it finds in the request, or undefined when the request doesn't carry it. */
export type Authenticate = (request: Request) => Principal | undefined | Promise<Principal | undefined>

/** The sign-in methods features add (features/iam), tried in order after the admin token. */
export const authenticators: Authenticate[] = []

// The one guard. It runs before every route mounted after it, so a route is private unless `isOpen` lists
// it. Handlers get `principal`. Comparing hashes keeps the comparison constant-time whatever the length.
export const guard = new Elysia({ name: 'guard' }).derive({ as: 'scoped' }, async ({ request, headers, status, server }) => {
  if (isOpen(request.method, new URL(request.url).pathname)) return { principal: null }
  const client: Client = { ip: server?.requestIP(request)?.address, userAgent: headers['user-agent']?.slice(0, 512) }
  const token = headers.authorization?.match(/^Bearer (.+)$/)?.[1]
  if (token && admin && timingSafeEqual(sha256(token), admin)) return { principal: { kind: 'admin', id: 'admin', ...client } as Principal }
  for (const authenticate of authenticators) {
    const principal = await authenticate(request)
    if (principal) return { principal: { ...principal, ...client } }
  }
  return status(401)
})
