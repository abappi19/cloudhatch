import { eq } from 'drizzle-orm'
import { db } from '@cloudhatch/db'
import { releaseQuota } from '@cloudhatch/feature-projects'
import { type Incus, IncusError } from '@cloudhatch/incus'
import type { Handler, Handlers } from '@cloudhatch/jobs'
import { type Volume, volumes } from '../db/volumes.schema'

const missing = (error: unknown) => error instanceof IncusError && error.code === 404

/** The volume's disk device on an instance, named by the volume's ID, with its limits. */
const disk = (volume: Volume) => ({
  type: 'disk',
  pool: volume.pool,
  source: volume.id,
  ...(volume.readLimit ? { 'limits.read': volume.readLimit } : {}),
  ...(volume.writeLimit ? { 'limits.write': volume.writeLimit } : {}),
})

/** Gives `instance` the volume's disk device, or takes it away when `device` is undefined. Safe to run twice. */
async function setDisk(incus: Incus, instance: string, volume: Volume, device?: Record<string, string>) {
  const { config, devices, profiles, type } = await incus.instances.get(instance)
  const { [volume.id]: _, ...others } = devices
  const operation = await incus.instances.replace(instance, {
    config,
    profiles,
    devices: device ? { ...others, [volume.id]: type === 'container' ? { ...device, path: `/mnt/${volume.id}` } : device } : others,
  })
  await incus.operations.wait(operation.id)
}

/**
 * The volume jobs, against `incus(project, nodeId)` (`incusFor`): the Incus project of the volume's project,
 * where its instances are too, on the volume's node.
 * Each step checks Incus before it changes it, so a step that runs again does nothing new. A job whose
 * last attempt fails leaves the volume in status `error`, from which it can be deleted.
 */
export const volumeJobs = (incus: (project: string, nodeId?: string) => Incus): Handlers => {
  const on = (volume: Volume) => incus(volume.projectId, volume.nodeId ?? undefined)
  const load = (id: string) => db.select().from(volumes).where(eq(volumes.id, id)).get()
  const settle = (id: string, set: Partial<Volume>) => db.update(volumes).set(set).where(eq(volumes.id, id))
  const pool = (volume: Volume) => on(volume).storage(volume.pool).volumes

  const handlers: Handlers = {
    async 'volume.create'(job) {
      const volume = await load(job.resourceId)
      if (!volume) return { done: true }
      try {
        await pool(volume).get(volume.id)
      } catch (error) {
        if (!missing(error)) throw error
        await pool(volume).create({ name: volume.id, content_type: volume.format, description: volume.name, config: { size: `${volume.sizeGib}GiB` } })
      }
      await settle(volume.id, { status: 'available' })
      return { done: true }
    },
    async 'volume.update'(job) {
      const volume = (await load(job.resourceId))!
      const { config, description } = await pool(volume).get(volume.id)
      await pool(volume).update(volume.id, { description, config: { ...config, size: `${volume.sizeGib}GiB` } })
      if (volume.instanceId) await setDisk(on(volume), volume.instanceId, volume, disk(volume))
      await settle(volume.id, { status: volume.instanceId ? 'in-use' : 'available' })
      return { done: true }
    },
    async 'volume.attach'(job) {
      const volume = (await load(job.resourceId))!
      await setDisk(on(volume), volume.instanceId!, volume, disk(volume))
      await settle(volume.id, { status: 'in-use' })
      return { done: true }
    },
    async 'volume.detach'(job) {
      const volume = (await load(job.resourceId))!
      try {
        await setDisk(on(volume), volume.instanceId!, volume)
      } catch (error) {
        if (!missing(error)) throw error // the instance is gone, and the disk with it
      }
      await settle(volume.id, { status: 'available', instanceId: null })
      return { done: true }
    },
    async 'volume.delete'(job) {
      const volume = await load(job.resourceId)
      if (!volume) return { done: true }
      // Attached only when its project is being deleted; the API refuses otherwise.
      if (volume.instanceId) {
        try {
          await setDisk(on(volume), volume.instanceId, volume)
        } catch (error) {
          if (!missing(error)) throw error
        }
      }
      try {
        await pool(volume).delete(volume.id)
      } catch (error) {
        if (!missing(error)) throw error
      }
      await db.delete(volumes).where(eq(volumes.id, volume.id))
      await releaseQuota(volume.projectId, 'diskGb', volume.sizeGib)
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
  ) as Handlers
}
