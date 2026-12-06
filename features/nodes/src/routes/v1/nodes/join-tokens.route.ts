import { Elysia, t } from 'elysia'
import { env } from '@cloudhatch/core/consts/env'
import { isClusterAdmin, guard } from '@cloudhatch/core/middlewares/guard'
import { publicUrl } from '@cloudhatch/core/utils/public-url'
import { nodeRoles } from '@cloudhatch/db/schema/nodes.schema'
import { INSTALL_SCRIPT } from '../../../consts/nodes.const'
import { createJoinToken } from '../../../services/join.service'

/** POST /v1/nodes/join-tokens: a one-time token, and the command that installs cloudhatch and joins with it. */
export const joinTokensRoute = new Elysia().use(guard).post(
  '/join-tokens',
  async ({ principal, request, body, status }) => {
    if (!isClusterAdmin(principal)) return status(403)
    // The join listener on the cluster's public host (CLOUDHATCH_PUBLIC_URL, else the host the console was reached by).
    const made = await createJoinToken(`https://${new URL(publicUrl(request)).hostname}:${env.CLOUDHATCH_JOIN_PORT}`, principal!.id, body.roles)
    return { ...made, command: `curl -fsSL ${INSTALL_SCRIPT} | sh -s -- --join ${made.token}` }
  },
  {
    body: t.Object({ roles: t.Optional(t.Array(t.UnionEnum(nodeRoles), { minItems: 1 })) }),
    detail: { summary: 'Make a one-time token for adding a node' },
  },
)
