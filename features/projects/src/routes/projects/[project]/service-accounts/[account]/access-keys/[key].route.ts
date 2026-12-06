import { Elysia } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { deleteAccessKey, record } from '@cloudhatch/feature-iam'
import { serviceAccountScope } from '../../../../../../middlewares/service-account-scope.middleware'

export const accessKeyRoute = new Elysia()
  .use(guard)
  .use(serviceAccountScope)
  .delete(
    '/:key',
    async ({ principal, projectId, account, params, status }) => {
      if (!(await deleteAccessKey(account.id, params.key))) return status(404, { message: 'No such access key.' })
      await record(principal, {
        resourceType: 'service-account',
        resourceId: account.id,
        projectId,
        action: 'service-account.access-key.delete',
        message: params.key,
      })
      return { ok: true }
    },
    { detail: { summary: "Delete a service account's access key" } },
  )
