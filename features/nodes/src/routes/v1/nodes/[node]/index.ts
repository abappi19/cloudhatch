import { eq } from 'drizzle-orm'
import { Elysia, t } from 'elysia'
import { isClusterAdmin, guard } from '@cloudhatch/core/middlewares/guard'
import { db } from '@cloudhatch/db'
import { nodes } from '@cloudhatch/db/schema/nodes.schema'
import { NODE_COLUMNS } from '../../../../consts/node-columns.const'
import { drainRoute } from './drain.route'

/** /v1/nodes/:node: one node. */
export const nodeRoutes = new Elysia({ prefix: '/:node' })
  .use(guard)
  .get(
    '/',
    async ({ principal, params, status }) => {
      if (!isClusterAdmin(principal)) return status(403)
      const [node] = await db.select(NODE_COLUMNS).from(nodes).where(eq(nodes.id, params.node))
      return node ?? status(404)
    },
    { params: t.Object({ node: t.String() }), detail: { summary: 'Read a node' } },
  )
  .use(drainRoute)
