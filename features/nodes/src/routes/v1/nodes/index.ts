import { Elysia } from 'elysia'
import { isClusterAdmin, guard } from '@cloudhatch/core/middlewares/guard'
import { db } from '@cloudhatch/db'
import { nodes } from '@cloudhatch/db/schema/nodes.schema'
import { NODE_COLUMNS } from '../../../consts/node-columns.const'
import { nodeRoutes } from './[node]'
import { joinRoute } from './join.route'
import { joinTokensRoute } from './join-tokens.route'

/** /v1/nodes: the cluster's machines. Cluster admins only. */
export const nodesRoutes = new Elysia({ prefix: '/nodes' })
  .use(guard)
  .get('/', ({ principal, status }) => (isClusterAdmin(principal) ? db.select(NODE_COLUMNS).from(nodes).orderBy(nodes.name) : status(403)), {
    detail: { summary: "List the cluster's nodes" },
  })
  .use(joinTokensRoute)
  .use(joinRoute)
  .use(nodeRoutes)
