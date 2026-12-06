import { Elysia, t } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { createAccessKey, listAccessKeys, record } from '@cloudhatch/feature-iam'
import { serviceAccountScope } from '../../../../../../middlewares/service-account-scope.middleware'
import { accessKeyRoute } from './[key].route'

export const accessKeysRoutes = new Elysia({ prefix: '/access-keys' })
  .use(guard)
  .use(serviceAccountScope)
  .get('', ({ account }) => listAccessKeys(account.id), { detail: { summary: "List a service account's access keys" } })
  .post(
    '',
    async ({ principal, projectId, account, body, status }) => {
      const key = await createAccessKey(account.id, body.name)
      await record(principal, {
        resourceType: 'service-account',
        resourceId: account.id,
        projectId,
        action: 'service-account.access-key.create',
        message: key.id,
      })
      return status(201, key)
    },
    {
      body: t.Object({ name: t.Optional(t.String({ maxLength: 64 })) }),
      detail: { summary: 'Make an access key for a service account', description: 'The secret is in this response only; it is never shown again.' },
    },
  )
  .use(accessKeyRoute)
