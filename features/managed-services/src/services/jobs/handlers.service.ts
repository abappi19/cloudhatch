import type { Handler, Handlers } from '@cloudhatch/jobs'
import { eq } from 'drizzle-orm'
import { db } from '@cloudhatch/db'
import type { Size } from '@cloudhatch/managed'
import { managedServices } from '../../db/managed-services.schema'
import { giveQuota, resizeDelta, usageOf } from '../quota.service'
import { publishJob } from '../registry/publish.service'
import { backupJob } from './backup.service'
import { createJob } from './create.service'
import { deleteJob } from './delete.service'
import { startJob, stopJob } from './power.service'
import { resizeJob } from './resize.service'
import { restoreJob } from './restore.service'

/**
 * Marks the service `failed` when the job's last attempt fails (the engine then logs the error), and gives
 * back the quota a failed create or resize up took.
 */
const failing =
  (handler: Handler): Handler =>
  async (job) => {
    try {
      return await handler(job)
    } catch (error) {
      if (job.attempts + 1 >= job.maxAttempts) {
        const [service] = await db.update(managedServices).set({ status: 'failed' }).where(eq(managedServices.id, job.resourceId)).returning()
        if (service && job.kind === 'managed.create') await giveQuota(service.projectId, usageOf(service.size as Size, service.storageGb))
        if (service && job.kind === 'managed.resize') await giveQuota(service.projectId, resizeDelta(job.state.from as Size, job.state.size as Size))
      }
      throw error
    }
  }

/** The managed services' job handlers, for the app's job worker. A failed backup leaves the service as it was. */
export const managedJobs: Handlers = {
  'managed.create': failing(createJob),
  'managed.start': failing(startJob),
  'managed.stop': failing(stopJob),
  'managed.resize': failing(resizeJob),
  'managed.restore': failing(restoreJob),
  'managed.delete': failing(deleteJob),
  'managed.backup': backupJob,
  'managed.publish': publishJob,
}
