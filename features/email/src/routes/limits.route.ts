import { Elysia, t } from 'elysia'
import { guard, isClusterAdmin } from '@cloudhatch/core/middlewares/guard'
import { dailyLimit, setDailyLimit } from '../services/messages.service'

const params = t.Object({ project: t.String() })

// /v1/projects/:project/email/limits
export const limitsRoute = new Elysia()
  .use(guard)
  .get('/limits', async ({ params }) => ({ perDay: await dailyLimit(params.project) }), {
    params,
    detail: { tags: ['Email'], summary: "The project's sending limit: recipients a day" },
  })
  .put(
    '/limits',
    async ({ params, body, principal, status }) => {
      if (!isClusterAdmin(principal)) return status(403, 'Only a cluster admin can change sending limits')
      await setDailyLimit(params.project, body.perDay, principal!)
      return body
    },
    {
      params,
      body: t.Object({ perDay: t.Integer({ minimum: 0, maximum: 10_000_000 }) }),
      detail: { tags: ['Email'], summary: "Set the project's sending limit" },
    },
  )
