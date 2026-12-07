import { eq } from 'drizzle-orm'
import { Elysia, t } from 'elysia'
import { isClusterAdmin, guard } from '@cloudhatch/core/middlewares/guard'
import { db } from '@cloudhatch/db'
import { nodes } from '@cloudhatch/db/schema/nodes.schema'
import { NODE_COLUMNS } from '../../../../consts/node-columns.const'

/** POST /v1/nodes/:node/drain: the scheduler places nothing new on a draining node. */
export const drainRoute = new Elysia().use(guard).post(
  '/drain',
  async ({ principal, params, status }) => {
    if (!isClusterAdmin(principal)) return status(403)
    const [node] = await db.update(nodes).set({ status: 'draining' }).where(eq(nodes.id, params.node)).returning(NODE_COLUMNS)
    return node ?? status(404)
  },
  { params: t.Object({ node: t.String() }), detail: { summary: 'Drain a node' } },
)
