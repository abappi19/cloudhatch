import { eq } from 'drizzle-orm'
import { Elysia, t } from 'elysia'
import { isClusterAdmin, guard } from '@cloudhatch/core/middlewares/guard'
import { db } from '@cloudhatch/db'
import { nodes } from '@cloudhatch/db/schema/nodes.schema'
import { NODE_COLUMNS } from '../../../../consts/node-columns.const'
import { removeNode } from '../../../../services/removal.service'
import { drainRoute } from './drain.route'

/** /v1/nodes/:node: one node, read and removed. */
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
  .delete(
    '/',
    async ({ principal, params, status }) => {
      if (!isClusterAdmin(principal)) return status(403)
      const result = await removeNode(params.node)
      if (!result) return status(404)
      if ('refused' in result) return status(409, { message: result.refused })
      return status(204)
    },
    { params: t.Object({ node: t.String() }), detail: { summary: 'Remove a node from the cluster' } },
  )
  .use(drainRoute)
