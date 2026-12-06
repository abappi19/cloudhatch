import type { Handler } from '@cloudhatch/jobs'
import { loadService, queueJob, updateService } from '../services.service'
import { takeBackup } from './backup.service'
import { context, unlessMissing } from './context.service'

/**
 * managed.delete: a final backup (unless `state.skipFinalBackup`), then the instance stopped and deleted.
 * The row stays as `deleted` with its backups, and the database it kept its data in goes the same way.
 */
export const deleteJob: Handler = async (job) => {
  const { service, engine, incus } = await context(job.resourceId)
  switch (job.step) {
    case 'start': {
      const running = (await unlessMissing(() => incus.get(service.id)))?.status === 'Running'
      if (running && engine.backup && !job.state.skipFinalBackup) await takeBackup(service, engine, 'final', job.id)
      return { next: 'remove' }
    }
    case 'remove': {
      const instance = await unlessMissing(() => incus.get(service.id))
      if (instance?.status === 'Running') await incus.wait((await incus.setState(service.id, { action: 'stop', force: true })).id)
      if (instance) await incus.wait((await incus.delete(service.id)).id)
      await updateService(service.id, { status: 'deleted' })
      if (service.linkedId) {
        const linked = await loadService(service.linkedId)
        if (linked.status !== 'deleting' && linked.status !== 'deleted') {
          await updateService(linked.id, { status: 'deleting' })
          await queueJob(linked, 'delete', job.actor, job.state)
        }
      }
      return { done: true }
    }
  }
  throw new Error(`Unknown step ${job.step}`)
}
