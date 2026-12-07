import { Elysia } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { deleteUser, record } from '@cloudhatch/feature-iam'
import { serviceAccountScope } from '../../../../../middlewares/service-account-scope.middleware'
import { accessKeysRoutes } from './access-keys'
import { tokensRoutes } from './tokens'

export const serviceAccountRoutes = new Elysia({ prefix: '/:account' })
  .use(guard)
  .use(serviceAccountScope)
  .get('', ({ account }) => account, { detail: { summary: 'Get a service account' } })
  .delete(
    '',
    async ({ principal, projectId, account }) => {
      await deleteUser(account.id)
      await record(principal, { resourceType: 'service-account', resourceId: account.id, projectId, action: 'service-account.delete' })
      return { ok: true }
    },
    { detail: { summary: 'Delete a service account', description: 'Its API tokens and access keys stop working.' } },
  )
  .use(tokensRoutes)
  .use(accessKeysRoutes)
