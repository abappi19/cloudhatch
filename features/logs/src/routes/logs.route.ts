import { eq } from 'drizzle-orm'
import { Elysia, t } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { db } from '@cloudhatch/db'
import { projects } from '@cloudhatch/db/schema/orgs.schema'
import { searchLogs } from '../services/search.service'

const HOUR = 3_600_000

// /v1/projects/:project/logs
export const logsRoute = new Elysia()
  .use(guard)
  // ponytail: each project-scoped feature checks the project itself until features/projects exports a resolver.
  .onBeforeHandle(async ({ params, status }) => {
    const project = (params as { project: string }).project
    if (!(await db.select({ id: projects.id }).from(projects).where(eq(projects.id, project)).get())) return status(404, 'Project not found')
  })
  .get(
    '/',
    async ({ params, query }) => {
      const end = query.end ?? new Date()
      const start = query.start ?? new Date(end.getTime() - HOUR)
      return { items: await searchLogs({ projectId: params.project, resourceId: query.resourceId, text: query.q, start, end, limit: query.limit }) }
    },
    {
      params: t.Object({ project: t.String() }),
      query: t.Object({
        resourceId: t.Optional(t.String({ description: 'Only this resource, such as an instance' })),
        q: t.Optional(t.String({ description: 'Text the line contains' })),
        start: t.Optional(t.Date({ description: 'Default: an hour before `end`' })),
        end: t.Optional(t.Date({ description: 'Default: now' })),
        limit: t.Integer({ minimum: 1, maximum: 1000, default: 100 }),
      }),
      response: t.Object({ items: t.Array(t.Object({ time: t.Date(), resourceId: t.String(), stream: t.String(), message: t.String() })) }),
      detail: { summary: "Search a project's logs, newest first", tags: ['Monitoring'] },
    },
  )
