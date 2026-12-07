import { Elysia } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { deleteToken, record } from '@cloudhatch/feature-iam'
import { serviceAccountScope } from '../../../../../../middlewares/service-account-scope.middleware'

export const tokenRoute = new Elysia()
  .use(guard)
  .use(serviceAccountScope)
  .delete(
    '/:token',
    async ({ principal, projectId, account, params, status }) => {
      if (!(await deleteToken(account.id, params.token))) return status(404, { message: 'No such token.' })
      await record(principal, {
        resourceType: 'service-account',
        resourceId: account.id,
        projectId,
        action: 'service-account.token.delete',
        message: params.token,
      })
      return { ok: true }
    },
    { detail: { summary: "Revoke a service account's API token" } },
  )
