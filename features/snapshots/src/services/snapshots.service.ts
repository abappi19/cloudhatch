import { and, eq, getTableColumns } from 'drizzle-orm'
import { status } from 'elysia'
import { db } from '@cloudhatch/db'
import { getVolume, volumes } from '@cloudhatch/feature-volumes'
import { enqueue } from '@cloudhatch/jobs'
import { type Snapshot, snapshots } from '../db/snapshots.schema'

// Reads join volumes, so the snapshots of a deleted volume (gone from Incus with it) never show.
const live = () => db.select(getTableColumns(snapshots)).from(snapshots).innerJoin(volumes, eq(snapshots.volumeId, volumes.id))

export const listSnapshots = (projectId: string, volumeId?: string) =>
  live()
    .where(and(eq(snapshots.projectId, projectId), volumeId ? eq(snapshots.volumeId, volumeId) : undefined))
    .orderBy(snapshots.createdAt)

export async function getSnapshot(projectId: string, id: string) {
  const snapshot = await live()
    .where(and(eq(snapshots.projectId, projectId), eq(snapshots.id, id)))
    .get()
  if (!snapshot) throw status(404, 'Snapshot not found')
  return snapshot
}

const queue = (snapshot: Snapshot, kind: string, actor: string) =>
  enqueue({ kind, resourceType: 'snapshot', resourceId: snapshot.id, projectId: snapshot.projectId, actor })

/** Takes a snapshot of the volume, attached or not. */
export async function createSnapshot(projectId: string, { volumeId, name }: { volumeId: string; name: string }, actor: string) {
  const volume = await getVolume(projectId, volumeId)
  if (volume.status !== 'available' && volume.status !== 'in-use') throw status(409, `The volume is ${volume.status}`)
  if (
    await db
      .select({ id: snapshots.id })
      .from(snapshots)
      .where(and(eq(snapshots.volumeId, volumeId), eq(snapshots.name, name)))
      .get()
  )
    throw status(409, `The volume has a snapshot named ${name} already`)
  const [snapshot] = await db.insert(snapshots).values({ projectId, volumeId, name, sizeGib: volume.sizeGib }).returning()
  await queue(snapshot!, 'snapshot.create', actor)
  return snapshot!
}

/** Rolls the volume back to the snapshot, size included. The volume must be detached. */
export async function restoreSnapshot(projectId: string, id: string, actor: string) {
  const snapshot = await getSnapshot(projectId, id)
  if (snapshot.status !== 'available') throw status(409, `The snapshot is ${snapshot.status}`)
  const volume = await getVolume(projectId, snapshot.volumeId)
  if (volume.status !== 'available')
    throw status(409, volume.status === 'in-use' ? `Detach the volume from ${volume.instanceId} first` : `The volume is ${volume.status}`)
  await db.update(volumes).set({ status: 'updating' }).where(eq(volumes.id, volume.id))
  const [saved] = await db.update(snapshots).set({ status: 'restoring' }).where(eq(snapshots.id, id)).returning()
  await queue(snapshot, 'snapshot.restore', actor)
  return saved!
}

export async function deleteSnapshot(projectId: string, id: string, actor: string) {
  const snapshot = await getSnapshot(projectId, id)
  if (snapshot.status !== 'available' && snapshot.status !== 'error') throw status(409, `The snapshot is ${snapshot.status}`)
  const [saved] = await db.update(snapshots).set({ status: 'deleting' }).where(eq(snapshots.id, id)).returning()
  await queue(snapshot, 'snapshot.delete', actor)
  return saved!
}
