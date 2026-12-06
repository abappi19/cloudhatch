import { Elysia, t } from 'elysia'
import { env } from '@cloudhatch/core/consts/env'
import { join, JoinRefused } from '../../../services/join.service'

/**
 * POST /v1/nodes/join, on the join listener only: the joining machine has the token's secret and its
 * certificate request. Answers with the agent listener's URL on the same host.
 */
export const joinRoute = new Elysia().post(
  '/join',
  async ({ body, request, status }) => {
    try {
      const agentUrl = `wss://${new URL(request.url).hostname}:${env.CLOUDHATCH_AGENT_PORT}`
      return { ...(await join(body.secret, body.name, body.csr)), agentUrl }
    } catch (error) {
      if (error instanceof JoinRefused) return status(error.status, { message: error.message })
      throw error
    }
  },
  {
    body: t.Object({
      secret: t.String({ minLength: 1 }),
      name: t.String({ pattern: '^[a-z0-9][a-z0-9-]{0,62}$' }),
      csr: t.String({ maxLength: 8192, description: "The node's certificate request, PEM" }),
    }),
    detail: { summary: 'Join the cluster with a join token' },
  },
)
