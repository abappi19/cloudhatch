import { Elysia, t } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { projectScope } from '@cloudhatch/feature-projects'
import { listActivity } from '../services/list.service'

const entry = t.Object({
  id: t.Integer(),
  projectId: t.Nullable(t.String()),
  resourceType: t.String(),
  resourceId: t.String(),
  action: t.String({ description: 'What happened and how it ended, such as `instance.create.done`' }),
  actor: t.String({ description: 'Who asked: a user, an access key or `system`' }),
  jobId: t.Nullable(t.String()),
  message: t.Nullable(t.String()),
  ip: t.Nullable(t.String({ description: 'Where the request that made the change came from' })),
  userAgent: t.Nullable(t.String()),
  createdAt: t.Date(),
})

// /v1/projects/:project/activity
export const activityRoute = new Elysia()
  .use(guard)
  .use(projectScope('activity'))
  .get('/', ({ params, query }) => listActivity(params.project, query), {
    params: t.Object({ project: t.String() }),
    query: t.Object({
      resourceId: t.Optional(t.String()),
      resourceType: t.Optional(t.String()),
      action: t.Optional(t.String()),
      actor: t.Optional(t.String()),
      since: t.Optional(t.Date()),
      until: t.Optional(t.Date()),
      before: t.Optional(t.Integer({ description: 'The `next` of the page before' })),
      limit: t.Optional(t.Integer({ minimum: 1, maximum: 500, default: 50 })),
    }),
    response: t.Object({ items: t.Array(entry), next: t.Nullable(t.Integer()) }),
    detail: { summary: "List a project's activity, newest first", tags: ['Activity'] },
  })
