import { Elysia, t } from 'elysia'
import { guard, isClusterAdmin } from '@cloudhatch/core/middlewares/guard'
import { listAccessLog } from '../../services/access-log.service'
import { settingsRoute } from './settings.route'

// /v1/cluster/access-log: every API request, for cluster admins.
export const accessLogRoute = new Elysia({ prefix: '/v1/cluster/access-log' })
  .use(guard)
  .onBeforeHandle(({ principal, status }) => {
    if (!isClusterAdmin(principal)) return status(403, { message: 'Only a cluster admin can read the access log.' })
  })
  .get('/', ({ query }) => listAccessLog(query), {
    query: t.Object({
      principalId: t.Optional(t.String({ description: 'A user ID, or `admin` for the admin token' })),
      ip: t.Optional(t.String()),
      path: t.Optional(t.String({ description: 'Paths that start with this' })),
      status: t.Optional(t.Integer()),
      since: t.Optional(t.Date()),
      until: t.Optional(t.Date()),
      before: t.Optional(t.Integer({ description: 'The `next` of the page before' })),
      limit: t.Optional(t.Integer({ minimum: 1, maximum: 1000, default: 100 })),
    }),
    detail: { tags: ['Operations'], summary: 'Read the API access log, newest first' },
  })
  .use(settingsRoute)
