import { Elysia, t } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { createToken, listTokens, record } from '@cloudhatch/feature-iam'
import { serviceAccountScope } from '../../../../../../middlewares/service-account-scope.middleware'
import { tokenRoute } from './[token].route'

const DAY_MS = 24 * 60 * 60 * 1000

export const tokensRoutes = new Elysia({ prefix: '/tokens' })
  .use(guard)
  .use(serviceAccountScope)
  .get('', ({ account }) => listTokens(account.id), { detail: { summary: "List a service account's API tokens" } })
  .post(
    '',
    async ({ principal, projectId, account, body, status }) => {
      const token = await createToken(account.id, body.name, body.expiresInDays ? new Date(Date.now() + body.expiresInDays * DAY_MS) : undefined)
      await record(principal, {
        resourceType: 'service-account',
        resourceId: account.id,
        projectId,
        action: 'service-account.token.create',
        message: body.name,
      })
      return status(201, token)
    },
    {
      body: t.Object({ name: t.String({ minLength: 1, maxLength: 64 }), expiresInDays: t.Optional(t.Integer({ minimum: 1, maximum: 3650 })) }),
      detail: { summary: 'Make an API token for a service account', description: 'The token is in this response only; it is never shown again.' },
    },
  )
  .use(tokenRoute)
