import { guard } from '@cloudhatch/core/middlewares/guard'
import { Elysia, t } from 'elysia'
import { can, projectScope } from '@cloudhatch/feature-projects'
import { findInstance } from '../../services/instances/instances.service'

// Apart from the instance, since user data often holds secrets: only those who may change instances read it.
export const userDataRoute = new Elysia()
  .use(guard)
  .use(projectScope('instance'))
  .get(
    '/:id/user-data',
    async ({ projectId, params, principal, status }) => {
      if (!(await can(principal ?? null, projectId, 'instance.change'))) return status(403, 'Only an editor can read an instance’s user data')
      const instance = await findInstance(projectId, params.id)
      return instance ? { userData: instance.userData } : status(404, 'Instance not found')
    },
    {
      response: { 200: t.Object({ userData: t.Nullable(t.String()) }), 403: t.String(), 404: t.String() },
      detail: { tags: ['Compute'], summary: 'Read an instance’s cloud-init user data (editors only)' },
    },
  )
