import { eq } from 'drizzle-orm'
import { db } from '@cloudhatch/db'
import { instances } from '@cloudhatch/feature-instances'
import { type Incus, IncusError } from '@cloudhatch/incus'
import type { Handler, Handlers } from '@cloudhatch/jobs'
import { type InstanceSnapshot, instanceSnapshots } from '../db/instance-snapshots.schema'

const missing = (error: unknown) => error instanceof IncusError && error.code === 404

/**
 * The instance snapshot jobs, against the instance's node and Incus project. Each checks Incus first, so it
 * can run twice. A job whose last attempt fails leaves the snapshot in status `error`.
 */
export const instanceSnapshotJobs = (incus: (project: string, nodeId?: string) => Incus): Handlers => {
  const load = async (id: string) => {
    const [row] = await db
      .select()
      .from(instanceSnapshots)
      .innerJoin(instances, eq(instanceSnapshots.instanceId, instances.id))
      .where(eq(instanceSnapshots.id, id))
    if (!row) return undefined
    const { instance_snapshots: snapshot, instances: instance } = row
    const client = incus(instance.projectId, instance.nodeId ?? undefined)
    return { snapshot, instance, client, taken: client.instances.snapshots(instance.id) }
  }
  const settle = (id: string, set: Partial<InstanceSnapshot>) => db.update(instanceSnapshots).set(set).where(eq(instanceSnapshots.id, id))

  const handlers: Handlers = {
    async 'instance-snapshot.create'(job) {
      const found = await load(job.resourceId)
      if (!found) return { done: true }
      const { snapshot, client, taken } = found
      if (!(await taken.list()).some((s) => s.name === snapshot.id)) await client.operations.wait((await taken.create(snapshot.id)).id)
      await settle(snapshot.id, { status: 'available' })
      return { done: true }
    },
    async 'instance-snapshot.restore'(job) {
      const { snapshot, instance, client } = (await load(job.resourceId))!
      await client.operations.wait((await client.instances.restore(instance.id, snapshot.id)).id)
      await settle(snapshot.id, { status: 'available' })
      return { done: true }
    },
    async 'instance-snapshot.delete'(job) {
      const found = await load(job.resourceId)
      if (found) {
        try {
          await found.client.operations.wait((await found.taken.delete(found.snapshot.id)).id)
        } catch (error) {
          if (!missing(error)) throw error // the instance or the snapshot is gone already
        }
      }
      await db.delete(instanceSnapshots).where(eq(instanceSnapshots.id, job.resourceId))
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
