import type { Handler, Handlers } from '@cloudhatch/jobs'
import { updateService } from '../services.service'
import { backupJob } from './backup.service'
import { createJob } from './create.service'
import { deleteJob } from './delete.service'
import { startJob, stopJob } from './power.service'
import { resizeJob } from './resize.service'
import { restoreJob } from './restore.service'

/** Marks the service `failed` when the job's last attempt fails; the engine then logs the error. */
const failing =
  (handler: Handler): Handler =>
  async (job) => {
    try {
      return await handler(job)
    } catch (error) {
      if (job.attempts + 1 >= job.maxAttempts) await updateService(job.resourceId, { status: 'failed' })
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
}
