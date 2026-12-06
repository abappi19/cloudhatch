import { Elysia, t } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { projectScope } from '@cloudhatch/feature-projects'
import { detail } from '../../../../consts/shapes.const'
import { siteStats } from '../../../../services/sites.service'

// /v1/projects/:project/analytics/sites/:site/stats
export const statsRoute = new Elysia()
  .use(guard)
  .use(projectScope('analytics-site'))
  .get(
    '/stats',
    async ({ params, query, status }) => (await siteStats(params.project, params.site, query.startAt, query.endAt)) ?? status(404, 'Site not found'),
    {
      params: t.Object({ project: t.String(), site: t.String() }),
      query: t.Object({ startAt: t.Date(), endAt: t.Date() }),
      detail: detail('Analytics', "A site's page views, visitors, visits, bounces and time on site over a range, as Umami counts them"),
    },
  )
