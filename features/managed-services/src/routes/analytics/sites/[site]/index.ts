import { Elysia, t } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { projectScope } from '@cloudhatch/feature-projects'
import { Site, detail } from '../../../../consts/shapes.const'
import { deleteSite, getSite } from '../../../../services/sites.service'
import { statsRoute } from './stats.route'

const params = t.Object({ project: t.String(), site: t.String() })

// /v1/projects/:project/analytics/sites/:site
export const siteRoute = new Elysia({ prefix: '/:site' })
  .use(guard)
  .use(projectScope('analytics-site'))
  .get('/', async ({ params, status }) => (await getSite(params.project, params.site)) ?? status(404, 'Site not found'), {
    params,
    response: { 200: Site, 404: t.String() },
    detail: detail('Analytics', 'Get an analytics site and its tracking snippet'),
  })
  .delete(
    '/',
    async ({ params, principal, status }) => ((await deleteSite(params.project, params.site, principal)) ? status(204) : status(404, 'Site not found')),
    {
      params,
      detail: detail('Analytics', 'Stop counting a site and delete its numbers'),
    },
  )
  .use(statsRoute)
