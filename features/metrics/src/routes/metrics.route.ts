import { eq } from 'drizzle-orm'
import { Elysia, t } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { db } from '@cloudhatch/db'
import { projects } from '@cloudhatch/db/schema/orgs.schema'
import { metricNames, metrics } from '../consts/metrics.const'
import { queryMetric } from '../services/query.service'

const HOUR = 3_600_000

// /v1/projects/:project/metrics
export const metricsRoute = new Elysia()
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
      const points = await queryMetric({ projectId: params.project, resourceId: query.resourceId, metric: query.metric, start, end, stepSeconds: query.step })
      return { metric: query.metric, unit: metrics[query.metric].unit, points }
    },
    {
      params: t.Object({ project: t.String() }),
      query: t.Object({
        resourceId: t.String({ description: 'The instance, such as `i-0f3a…`' }),
        metric: t.UnionEnum(metricNames),
        start: t.Optional(t.Date({ description: 'Default: an hour before `end`' })),
        end: t.Optional(t.Date({ description: 'Default: now' })),
        step: t.Integer({ minimum: 10, maximum: 86_400, default: 60, description: 'Seconds between points' }),
      }),
      response: t.Object({ metric: t.String(), unit: t.String(), points: t.Array(t.Object({ time: t.Date(), value: t.Number() })) }),
      detail: { summary: "Read a resource's metric over a time range, for charts", tags: ['Monitoring'] },
    },
  )
