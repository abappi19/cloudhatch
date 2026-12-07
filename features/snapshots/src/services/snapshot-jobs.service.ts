import { eq } from 'drizzle-orm'
import { db } from '@cloudhatch/db'
import { releaseQuota } from '@cloudhatch/feature-projects'
import { volumes } from '@cloudhatch/feature-volumes'
import { type Incus, IncusError } from '@cloudhatch/incus'
import type { Handler, Handlers } from '@cloudhatch/jobs'
import { type Snapshot, snapshots } from '../db/snapshots.schema'

const missing = (error: unknown) => error instanceof IncusError && error.code === 404

/**
 * The snapshot jobs, against the volume's node and Incus project, as the volume jobs are. Each step checks Incus first, so it
 * can run twice. A job whose last attempt fails leaves the snapshot in status `error`.
 */
export const snapshotJobs = (incus: (project: string, nodeId?: string) => Incus): Handlers => {
  const load = async (id: string) => {
    const [row] = await db.select().from(snapshots).innerJoin(volumes, eq(snapshots.volumeId, volumes.id)).where(eq(snapshots.id, id))
    if (!row) return undefined
    const client = incus(row.volumes.projectId, row.volumes.nodeId ?? undefined)
    return { snapshot: row.snapshots, volume: row.volumes, client, incusVolume: client.storage(row.volumes.pool).volumes }
  }
  const settle = (id: string, set: Partial<Snapshot>) => db.update(snapshots).set(set).where(eq(snapshots.id, id))

  const handlers: Handlers = {
    async 'snapshot.create'(job) {
      const found = await load(job.resourceId)
      if (!found) return { done: true }
      const { snapshot, volume, client, incusVolume } = found
      const taken = await incusVolume.snapshots(volume.id).list()
      if (!taken.some((s) => s.name === snapshot.id)) await client.operations.wait((await incusVolume.snapshots(volume.id).create(snapshot.id)).id)
      await settle(snapshot.id, { status: 'available' })
      return { done: true }
    },
    async 'snapshot.restore'(job) {
      const { snapshot, volume, incusVolume } = (await load(job.resourceId))!
      await incusVolume.update(volume.id, { restore: snapshot.id })
      await db.update(volumes).set({ status: 'available', sizeGib: snapshot.sizeGib }).where(eq(volumes.id, volume.id))
      if (volume.sizeGib > snapshot.sizeGib) await releaseQuota(volume.projectId, 'diskGb', volume.sizeGib - snapshot.sizeGib)
      await settle(snapshot.id, { status: 'available' })
      return { done: true }
    },
    async 'snapshot.delete'(job) {
      const found = await load(job.resourceId)
      if (found) {
        try {
          await found.client.operations.wait((await found.incusVolume.snapshots(found.volume.id).delete(found.snapshot.id)).id)
        } catch (error) {
          if (!missing(error)) throw error
        }
      }
      await db.delete(snapshots).where(eq(snapshots.id, job.resourceId))
      return { done: true }
    },
  }
  return Object.fromEntries(
    Object.entries(handlers).map(([kind, handler]) => [
      kind,
      (async (job) => {
        try {
          return await handler(job)
        } catch (error) {
          if (job.attempts + 1 >= job.maxAttempts) await settle(job.resourceId, { status: 'error' })
          throw error
        }
      }) as Handler,
    ]),
  )
}
