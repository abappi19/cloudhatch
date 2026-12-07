import { eq } from 'drizzle-orm'
import { db } from '@cloudhatch/db'
import { incusFor } from '@cloudhatch/feature-nodes'
import { IncusError } from '@cloudhatch/incus'
import type { Handlers, Job } from '@cloudhatch/jobs'
import { images } from '../db/images.schema'

const row = (id: string) => db.select().from(images).where(eq(images.id, id)).get()
const setStatus = (id: string, status: (typeof images.$inferSelect)['status']) => db.update(images).set({ status }).where(eq(images.id, id))

/** Runs a step, and marks the image failed when the step throws on the job's last attempt. */
async function lastTry<T>(job: Job, step: () => Promise<T>) {
  try {
    return await step()
  } catch (error) {
    if (job.attempts + 1 >= job.maxAttempts) await setStatus(job.resourceId, 'failed')
    throw error
  }
}

/**
 * The image jobs. `image.create` publishes the stopped instance on its node's Incus (`start`), then waits
 * for the operation (`wait`). `image.delete` removes it from Incus, then the row.
 *
 * ponytail: a crash between publishing and saving the `wait` step publishes twice, leaving an unnamed copy
 * in Incus; alias the image by its ID and look it up on rerun if that shows up.
 */
export const imageJobs: Handlers = {
  async 'image.create'(job) {
    const image = await row(job.resourceId)
    if (!image) return { done: true }
    return lastTry(job, async () => {
      const incus = incusFor(image.projectId, image.nodeId)
      if (job.step === 'start') {
        const operation = await incus.images.publish(image.sourceInstanceId, { name: image.name, 'cloudhatch.image': image.id })
        return { next: 'wait', state: { operation: operation.id } }
      }
      const operation = await incus.operations.wait(String(job.state.operation), 20)
      if (operation.status === 'Running') return { next: 'wait', delayMs: 2000 }
      const { architecture } = await incus.instances.get(image.sourceInstanceId)
      await db
        .update(images)
        .set({ status: 'available', fingerprint: String(operation.metadata?.fingerprint), arch: architecture })
        .where(eq(images.id, image.id))
      return { done: true }
    })
  },

  async 'image.delete'(job) {
    const image = await row(job.resourceId)
    if (!image) return { done: true }
    if (image.fingerprint) {
      const incus = incusFor(image.projectId, image.nodeId)
      try {
        await incus.operations.wait((await incus.images.delete(image.fingerprint)).id, 30)
      } catch (error) {
        if (!(error instanceof IncusError && error.code === 404)) throw error
      }
    }
    await db.delete(images).where(eq(images.id, image.id))
    return { done: true }
  },
}
