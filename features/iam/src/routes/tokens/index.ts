import { Elysia, t } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { record } from '../../services/activity.service'
import { createToken, listTokens } from '../../services/credentials.service'
import { tokenRoute } from './[token].route'

const DAY_MS = 24 * 60 * 60 * 1000

// The caller's own API tokens. The admin token from the environment isn't a user, so it has none.
export const tokensRoutes = new Elysia({ prefix: '/tokens' })
  .use(guard)
  .get('', ({ principal, status }) => (principal?.kind === 'user' ? listTokens(principal.id) : status(403, { message: 'Sign in as a user.' })), {
    detail: { summary: 'List your API tokens' },
  })
  .post(
    '',
    async ({ principal, body, status }) => {
      if (principal?.kind !== 'user') return status(403, { message: 'Sign in as a user.' })
      const expiresAt = body.expiresInDays ? new Date(Date.now() + body.expiresInDays * DAY_MS) : undefined
      const token = await createToken(principal.id, body.name, expiresAt)
      await record(principal, { resourceType: 'token', resourceId: token.id, action: 'token.create', message: body.name })
      return status(201, token)
    },
    {
      body: t.Object({ name: t.String({ minLength: 1, maxLength: 64 }), expiresInDays: t.Optional(t.Integer({ minimum: 1, maximum: 3650 })) }),
      detail: { summary: 'Make an API token', description: 'The token is in this response only; it is never shown again.' },
    },
  )
  .use(tokenRoute)
