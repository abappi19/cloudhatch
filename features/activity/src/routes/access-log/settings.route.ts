import { Elysia, t } from 'elysia'
import { guard, isClusterAdmin } from '@cloudhatch/core/middlewares/guard'
import { recordActivity } from '@cloudhatch/activity-log'
import { retentionDays, setRetentionDays } from '../../services/access-log.service'

const detail = (summary: string) => ({ tags: ['Operations'], summary })

// /v1/cluster/access-log/settings
export const settingsRoute = new Elysia()
  .use(guard)
  .onBeforeHandle(({ principal, status }) => {
    if (!isClusterAdmin(principal)) return status(403, { message: 'Only a cluster admin can change the access log.' })
  })
  .get('/settings', async () => ({ retentionDays: await retentionDays() }), { detail: detail('How many days the access log keeps') })
  .put(
    '/settings',
    async ({ body, principal }) => {
      await setRetentionDays(body.retentionDays)
      await recordActivity({
        resourceType: 'cluster',
        resourceId: 'access-log',
        action: 'access-log.retention.set',
        actor: principal!.id,
        ip: principal!.ip,
        userAgent: principal!.userAgent,
        message: `${body.retentionDays} days`,
      })
      return body
    },
    { body: t.Object({ retentionDays: t.Integer({ minimum: 1, maximum: 3650 }) }), detail: detail('Set how many days the access log keeps') },
  )
