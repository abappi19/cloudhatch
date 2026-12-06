import { and, eq } from 'drizzle-orm'
import { Elysia, t } from 'elysia'
import { guard, isClusterAdmin } from '@cloudhatch/core/middlewares/guard'
import { db } from '@cloudhatch/db'
import { activity } from '@cloudhatch/db/schema/activity.schema'
import { nodes } from '@cloudhatch/db/schema/nodes.schema'
import { enqueue } from '@cloudhatch/jobs'
import { planEvacuation } from '../../../../services/maintenance/plan.service'

const log = (nodeId: string, action: string, actor: string) => db.insert(activity).values({ resourceType: 'node', resourceId: nodeId, action, actor })
const detail = (summary: string, description?: string) => ({ tags: ['Cluster'], summary, description })

/** Puts a node in maintenance and empties it, or takes it out. Cluster admins only. */
export const maintenanceRoute = new Elysia({ prefix: '/v1/cluster/nodes/:node/maintenance' })
  .use(guard)
  .onBeforeHandle(({ principal, status }) => {
    if (!isClusterAdmin(principal)) return status(403, 'Only a cluster admin can put a node in maintenance')
  })
  .post(
    '/',
    async ({ params, query, principal, status }) => {
      if (!(await db.select({ id: nodes.id }).from(nodes).where(eq(nodes.id, params.node)).get())) return status(404, 'Node not found')
      const moves = await planEvacuation(params.node)
      if (query.preview === '1' || query.preview === 'true') return { moves }
      // A draining node takes no new placements, and its job moves what's on it.
      await db.update(nodes).set({ status: 'draining' }).where(eq(nodes.id, params.node))
      await enqueue({ kind: 'node.evacuate', resourceType: 'node', resourceId: params.node, actor: principal!.id })
      await log(params.node, 'node.maintenance.start', principal!.id)
      return status(202, { moves })
    },
    {
      query: t.Object({ preview: t.Optional(t.String({ description: '1 or true: only say what would move where' })) }),
      detail: detail(
        'Put a node in maintenance',
        'The node takes no new instances, and a job moves the ones on it to other nodes: a running VM live where Incus can, the rest stopped, moved and started. With preview, only says what would move where, and what stays and why (an attached volume, no room).',
      ),
    },
  )
  .delete(
    '/',
    async ({ params, principal, status }) => {
      const [node] = await db
        .update(nodes)
        .set({ status: 'ready' })
        .where(and(eq(nodes.id, params.node), eq(nodes.status, 'draining')))
        .returning({ id: nodes.id })
      if (!node)
        return (await db.select({ id: nodes.id }).from(nodes).where(eq(nodes.id, params.node)).get())
          ? status(409, 'The node is not in maintenance')
          : status(404, 'Node not found')
      await log(params.node, 'node.maintenance.end', principal!.id)
      return { status: 'ready' as const }
    },
    { detail: detail('Take a node out of maintenance', 'It takes new instances again; an evacuation still running stops.') },
  )
