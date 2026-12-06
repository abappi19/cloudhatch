import { Elysia, t } from 'elysia'
import { join, JoinRefused } from '../../../services/join.service'

/** POST /v1/nodes/join: open, since the joining machine has only the join token's secret. */
export const joinRoute = new Elysia().post(
  '/join',
  async ({ body, status }) => {
    try {
      return await join(body.secret, body.name)
    } catch (error) {
      if (error instanceof JoinRefused) return status(error.status, { message: error.message })
      throw error
    }
  },
  {
    body: t.Object({ secret: t.String({ minLength: 1 }), name: t.String({ pattern: '^[a-z0-9][a-z0-9-]{0,62}$' }) }),
    detail: { summary: 'Join the cluster with a join token' },
  },
)
