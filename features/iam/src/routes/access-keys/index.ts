import { Elysia, t } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { record } from '../../services/activity.service'
import { getUser } from '../../services/users.service'
import { createAccessKey, listAccessKeys } from '../../services/credentials.service'
import { accessKeyRoute } from './[key].route'

// The caller's own access keys, for AWS SDKs and CLIs pointed at this API (SigV4).
export const accessKeysRoutes = new Elysia({ prefix: '/access-keys' })
  .use(guard)
  .get('', ({ principal, status }) => (principal?.kind === 'user' ? listAccessKeys(principal.id) : status(403, { message: 'Sign in as a user.' })), {
    detail: { summary: 'List your access keys' },
  })
  .post(
    '',
    async ({ principal, body, status }) => {
      if (principal?.kind !== 'user') return status(403, { message: 'Sign in as a user.' })
      if ((await getUser(principal.id))?.projectId) return status(403, { message: "A service account can't make its own credentials. Ask a project admin." })
      const key = await createAccessKey(principal.id, body.name)
      await record(principal, { resourceType: 'access-key', resourceId: key.id, action: 'access-key.create' })
      return status(201, key)
    },
    {
      body: t.Object({ name: t.Optional(t.String({ maxLength: 64 })) }),
      detail: { summary: 'Make an access key', description: 'The secret is in this response only; it is never shown again.' },
    },
  )
  .use(accessKeyRoute)
