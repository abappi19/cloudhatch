import { Elysia, t } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { projectScope } from '@cloudhatch/feature-projects'
import { Hostname, SiteSettings } from '../consts/schemas.const'
import { createSite, listSites } from '../services/sites.service'
import { siteRoutes } from './[site]'

export const sitesRoutes = new Elysia({ prefix: '/v1/projects/:project/sites', tags: ['Sites'] })
  .use(guard)
  .use(projectScope('site'))
  .get('/', ({ projectId }) => listSites(projectId), { detail: { summary: 'List static websites' } })
  .post('/', async ({ projectId, body, status }) => status(201, await createSite(projectId, body)), {
    body: t.Object({ hostname: Hostname, bucketId: t.String({ description: 'A public bucket of the project' }), ...SiteSettings }),
    detail: { summary: 'Create a static website from a bucket', description: 'It is served once its hostname is verified: see `verification` in the answer.' },
  })
  .use(siteRoutes)
