import { Elysia, t } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { projectScope } from '@cloudhatch/feature-projects'
import { SiteSettings } from '../../consts/schemas.const'
import { deleteSite, getSite, updateSite } from '../../services/sites.service'
import { purgeRoute } from './purge.route'
import { verifyRoute } from './verify.route'

export const siteRoutes = new Elysia({ prefix: '/:site' })
  .use(guard)
  .use(projectScope('site'))
  .get('/', ({ projectId, params }) => getSite(projectId, params.site), { detail: { summary: 'Get a static website' } })
  .patch('/', async ({ projectId, params, body, principal, status }) => status(202, await updateSite(projectId, params.site, body, principal!.id)), {
    body: t.Object(SiteSettings),
    detail: { summary: 'Change what a site serves or how it caches' },
  })
  .delete('/', async ({ projectId, params, principal, status }) => status(202, await deleteSite(projectId, params.site, principal!.id)), {
    detail: { summary: 'Delete a static website (its bucket stays)' },
  })
  .use(verifyRoute)
  .use(purgeRoute)
