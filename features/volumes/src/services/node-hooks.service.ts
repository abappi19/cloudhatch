import { and, count, eq, isNotNull, ne } from 'drizzle-orm'
import { db } from '@cloudhatch/db'
import { moveBlockers, terminationHooks } from '@cloudhatch/feature-instances'
import { removalChecks } from '@cloudhatch/feature-nodes'
import { volumes } from '../db/volumes.schema'

// A volume lives on its node's local pool: the instance it is attached to can't move off the node with it,
// and the node can't leave the cluster while volumes remain on it.
moveBlockers.push(async (nodeId) =>
  (
    await db
      .select({ id: volumes.id, instanceId: volumes.instanceId })
      .from(volumes)
      .where(and(eq(volumes.nodeId, nodeId), isNotNull(volumes.instanceId)))
  ).map((v) => ({ instanceId: v.instanceId!, reason: `volume ${v.id} is attached, and lives on this node` })),
)

removalChecks.push(async (nodeId) => {
  const [row] = await db
    .select({ n: count() })
    .from(volumes)
    .where(and(eq(volumes.nodeId, nodeId), ne(volumes.status, 'deleting')))
  return row?.n ? `${row.n} volume${row.n === 1 ? '' : 's'} live on this node` : undefined
})

// Incus drops a terminated instance's disks with it, so its volumes are free to attach elsewhere or delete.
terminationHooks.push(async (instanceId) => {
  await db
    .update(volumes)
    .set({ status: 'available', instanceId: null })
    .where(and(eq(volumes.instanceId, instanceId), eq(volumes.status, 'in-use')))
})
