import { Elysia, t } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { nodeRoles } from '@cloudhatch/db/schema/nodes.schema'
import { Password, SESSION_COOKIE, sessionCookie, startSession, Username } from '@cloudhatch/feature-iam'
import { getCluster, setUpWithToken } from '../services/setup.service'

// Both open (index.ts adds them to the guard's open routes): no user exists before setup.
export const setupRoute = new Elysia()
  .use(guard)
  .get(
    '/v1/setup',
    async () => {
      const row = await getCluster()
      return { done: Boolean(row?.setupAt), clusterName: row?.name ?? null }
    },
    { detail: { summary: 'Whether the first-run setup is done', description: 'The console opens the setup wizard while it is not.' } },
  )
  .post(
    '/v1/setup',
    async ({ body, cookie, request, status }) => {
      const { token, ...input } = body
      const result = await setUpWithToken(token, input)
      if (result === 'bad-token') return status(401, { message: 'That setup token is wrong or already used. Run `cloudhatch setup-token` for a new one.' })
      if (result === 'taken') return status(409, { message: `The username ${input.admin.username} is taken.` })
      // Signs the new admin in, so the wizard goes on without asking for the password just chosen.
      cookie[SESSION_COOKIE]!.set(sessionCookie(await startSession(result.admin.id), request))
      return status(201, result)
    },
    {
      body: t.Object({
        token: t.String({ maxLength: 128, description: 'The one-time setup token cloudhatch printed when it started' }),
        admin: t.Object({ username: Username, password: Password }),
        clusterName: t.String({ minLength: 1, maxLength: 63 }),
        roles: t.Array(t.UnionEnum(nodeRoles), { minItems: 1, uniqueItems: true, description: "This machine's roles" }),
      }),
      detail: {
        summary: 'Run the first-run setup',
        description:
          "Creates the first cluster admin, names the cluster and saves this machine's roles. Works once, with the setup token. Signs the new admin in.",
      },
    },
  )
