import { and, eq, getTableColumns, ne } from 'drizzle-orm'
import { status } from 'elysia'
import { db } from '@cloudhatch/db'
import { findInstance, instances } from '@cloudhatch/feature-instances'
import { enqueue } from '@cloudhatch/jobs'
import { type InstanceSnapshot, instanceSnapshots } from '../db/instance-snapshots.schema'

// Reads join instances, so the snapshots of a terminated instance (gone from Incus with it) never show.
const live = () =>
  db
    .select(getTableColumns(instanceSnapshots))
    .from(instanceSnapshots)
    .innerJoin(instances, and(eq(instanceSnapshots.instanceId, instances.id), ne(instances.state, 'terminated')))

export const listInstanceSnapshots = (projectId: string, instanceId?: string) =>
  live()
    .where(and(eq(instanceSnapshots.projectId, projectId), instanceId ? eq(instanceSnapshots.instanceId, instanceId) : undefined))
    .orderBy(instanceSnapshots.createdAt)

export async function getInstanceSnapshot(projectId: string, id: string) {
  const snapshot = await live()
    .where(and(eq(instanceSnapshots.projectId, projectId), eq(instanceSnapshots.id, id)))
    .get()
  if (!snapshot) throw status(404, 'Snapshot not found')
  return snapshot
}

async function placedInstance(projectId: string, instanceId: string) {
  const instance = await findInstance(projectId, instanceId)
  if (!instance || instance.state === 'terminated') throw status(404, 'Instance not found')
  if (!instance.nodeId || (instance.state !== 'running' && instance.state !== 'stopped')) throw status(409, `The instance is ${instance.state}`)
  return instance
}

const queue = (snapshot: InstanceSnapshot, kind: string, actor: string) =>
  enqueue({ kind, resourceType: 'instance-snapshot', resourceId: snapshot.id, projectId: snapshot.projectId, actor })

/** Takes a snapshot of the instance's disk, config and devices, running or stopped. */
export async function createInstanceSnapshot(projectId: string, { instanceId, name }: { instanceId: string; name: string }, actor: string) {
  await placedInstance(projectId, instanceId)
  const taken = await db
    .select({ id: instanceSnapshots.id })
    .from(instanceSnapshots)
    .where(and(eq(instanceSnapshots.instanceId, instanceId), eq(instanceSnapshots.name, name)))
    .get()
  if (taken) throw status(409, `The instance has a snapshot named ${name} already`)
  const [snapshot] = await db.insert(instanceSnapshots).values({ projectId, instanceId, name }).returning()
  await queue(snapshot!, 'instance-snapshot.create', actor)
  return snapshot!
}

/** Rolls a stopped instance back to the snapshot. */
export async function restoreInstanceSnapshot(projectId: string, id: string, actor: string) {
  const snapshot = await getInstanceSnapshot(projectId, id)
  if (snapshot.status !== 'available') throw status(409, `The snapshot is ${snapshot.status}`)
  const instance = await placedInstance(projectId, snapshot.instanceId)
  if (instance.state !== 'stopped') throw status(409, 'Stop the instance first')
  const [saved] = await db.update(instanceSnapshots).set({ status: 'restoring' }).where(eq(instanceSnapshots.id, id)).returning()
  await queue(snapshot, 'instance-snapshot.restore', actor)
  return saved!
}

export async function deleteInstanceSnapshot(projectId: string, id: string, actor: string) {
  const snapshot = await getInstanceSnapshot(projectId, id)
  if (snapshot.status !== 'available' && snapshot.status !== 'error') throw status(409, `The snapshot is ${snapshot.status}`)
  const [saved] = await db.update(instanceSnapshots).set({ status: 'deleting' }).where(eq(instanceSnapshots.id, id)).returning()
  await queue(snapshot, 'instance-snapshot.delete', actor)
  return saved!
}
