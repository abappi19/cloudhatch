import { Elysia } from 'elysia'
import type { Principal } from '@cloudhatch/core/middlewares/guard'
import { LOGGED, PRUNE_EVERY_MS } from '../consts/access-log.const'
import { logRequest, pruneAccessLog } from '../services/access-log.service'

let pruning: Timer | undefined

// Logs every API request once its answer is sent, with the principal the guard found (none for open
// routes and refused ones), and prunes old entries every hour.
export const accessLogMiddleware = new Elysia({ name: 'access-log' })
  .onAfterResponse({ as: 'global' }, (ctx) => {
    const path = new URL(ctx.request.url).pathname
    if (!LOGGED.test(path)) return
    const principal = (ctx as { principal?: Principal | null }).principal
    const status = typeof ctx.set.status === 'number' ? ctx.set.status : 200
    logRequest({
      method: ctx.request.method,
      path,
      status,
      principalId: principal?.id,
      ip: principal?.ip ?? ctx.server?.requestIP(ctx.request)?.address,
      userAgent: principal?.userAgent ?? ctx.request.headers.get('user-agent')?.slice(0, 512),
    }).catch((error) => console.error(`Writing the access log failed: ${(error as Error).message}`))
  })
  .onStart(() => {
    pruning = setInterval(() => pruneAccessLog().catch((error) => console.error(`Pruning the access log failed: ${(error as Error).message}`)), PRUNE_EVERY_MS)
  })
  .onStop(() => clearInterval(pruning))
