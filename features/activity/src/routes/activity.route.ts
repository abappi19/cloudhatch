import { eq } from 'drizzle-orm'
import { Elysia, t } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { db } from '@cloudhatch/db'
import { projects } from '@cloudhatch/db/schema/orgs.schema'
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
  createdAt: t.Date(),
})

// /v1/projects/:project/activity
export const activityRoute = new Elysia()
  .use(guard)
  // ponytail: each project-scoped feature checks the project itself until features/projects exports a resolver.
  .onBeforeHandle(async ({ params, status }) => {
    const project = (params as { project: string }).project
    if (!(await db.select({ id: projects.id }).from(projects).where(eq(projects.id, project)).get())) return status(404, 'Project not found')
  })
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
