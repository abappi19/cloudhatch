import { Elysia, t } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { projectScope } from '@cloudhatch/feature-projects'
import { verifySite } from '../../services/verify.service'

export const verifyRoute = new Elysia()
  .use(guard)
  .use(projectScope('site'))
  .post('/verify', ({ projectId, params, principal }) => verifySite(projectId, params.site, principal!.id), {
    params: t.Object({ project: t.String(), site: t.String() }),
    detail: {
      summary: "Verify a site's hostname",
      description: "Checks the TXT record the site's `verification` names, or a DNS zone of the project's in cloudhatch, then gets a certificate.",
    },
  })
