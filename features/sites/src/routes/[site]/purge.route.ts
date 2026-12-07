import { Elysia, t } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { projectScope } from '@cloudhatch/feature-projects'
import { purgeSite } from '../../services/purge.service'

export const purgeRoute = new Elysia()
  .use(guard)
  .use(projectScope('site'))
  .post('/purge', async ({ projectId, params, body, principal, status }) => status(202, await purgeSite(projectId, params.site, body.prefix, principal!.id)), {
    params: t.Object({ project: t.String(), site: t.String() }),
    body: t.Object({
      prefix: t.Optional(t.String({ pattern: '^/', description: "A path prefix; HAProxy's cache can't drop one path, so the whole site's cache is emptied" })),
    }),
    detail: { summary: "Empty a site's cache on the edge nodes" },
  })
