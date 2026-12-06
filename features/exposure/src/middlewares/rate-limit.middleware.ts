import { Elysia } from 'elysia'
import type { Principal } from '@cloudhatch/core/middlewares/guard'
import { RATE_PER_IP, RATE_PER_PRINCIPAL, RATE_WINDOW_MS } from '../consts/exposure.const'

// Fixed one-minute windows: key → count and when the window ends.
// ponytail: in memory, one control-plane process; a shared counter when the control plane runs on several nodes.
const windows = new Map<string, { count: number; until: number }>()

/** Counts one request against `key`; the seconds to wait when it is over `limit`, else undefined. */
export function hit(key: string, limit: number, now = Date.now()) {
  let window = windows.get(key)
  if (!window || window.until <= now) {
    if (windows.size > 100_000) for (const [k, w] of windows) if (w.until <= now) windows.delete(k)
    window = { count: 0, until: now + RATE_WINDOW_MS }
    windows.set(key, window)
  }
  window.count++
  return window.count > limit ? Math.ceil((window.until - now) / 1000) : undefined
}

const tooMany = (retryAfter: number) =>
  new Response(JSON.stringify({ message: 'Too many requests. Slow down and try again shortly.' }), {
    status: 429,
    headers: { 'content-type': 'application/json', 'retry-after': String(retryAfter) },
  })

/** A limit per client address before anything else runs, and one per principal once the guard knows who it is. */
export const rateLimit = new Elysia({ name: 'rate-limit' })
  .onRequest(({ request, server }) => {
    const address = server?.requestIP(request)?.address
    const wait = address ? hit(`ip:${address}`, RATE_PER_IP) : undefined
    if (wait) return tooMany(wait)
  })
  .onBeforeHandle({ as: 'global' }, (context) => {
    const principal = (context as { principal?: Principal | null }).principal
    const wait = principal ? hit(`principal:${principal.id}`, RATE_PER_PRINCIPAL) : undefined
    if (wait) return tooMany(wait)
  })
