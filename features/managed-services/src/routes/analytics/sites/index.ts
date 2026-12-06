import { Elysia, t } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { projectScope } from '@cloudhatch/feature-projects'
import { Site, detail } from '../../../consts/shapes.const'
import { createSite, listSites } from '../../../services/sites.service'
import { siteRoute } from './[site]'

const params = t.Object({ project: t.String() })

// /v1/projects/:project/analytics/sites
export const sitesRoute = new Elysia({ prefix: '/analytics/sites' })
  .use(guard)
  .use(projectScope('analytics-site'))
  .get('/', ({ params }) => listSites(params.project), { params, response: t.Array(Site), detail: detail('Analytics', 'List the analytics sites') })
  .post('/', async ({ params, body, principal, status }) => status(201, await createSite(params.project, body, principal)), {
    params,
    body: t.Object({
      name: t.String({ minLength: 1, maxLength: 100 }),
      domain: t.String({ minLength: 1, maxLength: 253, pattern: '^[A-Za-z0-9.-]+$', description: 'The domain the site is served from, such as `example.com`' }),
    }),
    response: { 201: Site, 409: t.String() },
    detail: detail('Analytics', "Add a site to count, in the project's Umami"),
  })
  .use(siteRoute)
