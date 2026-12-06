import type { Handler } from '@cloudhatch/jobs'
import type { Size } from '@cloudhatch/managed'
import { giveQuota, usageOf } from '../quota.service'
import { removeSecret } from '@cloudhatch/feature-secrets'
import { deps } from '../deps.service'
import { removeTokenKey } from '../registry/token.service'
import { loadService, passwordSecret, queueJob, updateService } from '../services.service'
import { takeBackup } from './backup.service'
import { context, unlessMissing } from './context.service'

/**
 * managed.delete: a final backup (unless `state.skipFinalBackup`), then the instance stopped and deleted.
 * The row stays as `deleted` with its backups (its password secret goes), and the database it kept its data in goes the same way.
 */
export const deleteJob: Handler = async (job) => {
  const { service, engine, incus } = await context(job.resourceId)
  switch (job.step) {
    case 'start': {
      const running = service.nodeId && (await unlessMissing(() => incus.instances.get(service.id)))?.status === 'Running'
      if (running && engine.backup && !job.state.skipFinalBackup) await takeBackup(service, engine, 'final', job.id)
      return { next: 'remove' }
    }
    case 'remove': {
      const instance = service.nodeId ? await unlessMissing(() => incus.instances.get(service.id)) : undefined
      if (instance?.status === 'Running') await incus.operations.wait((await incus.instances.setState(service.id, { action: 'stop', force: true })).id)
      if (instance) await incus.operations.wait((await incus.instances.delete(service.id)).id)
      await updateService(service.id, { status: 'deleted' })
      await removeSecret(service.projectId, passwordSecret(service))
      if (engine.tokenAuth) await removeTokenKey(service)
      // A project bucket stays for the project's other services, and goes with the project.
      if (engine.objectStorage === true) await deps().serviceBucket.revoke(service.projectId, service.id)
      if (service.hostname) await deps().applyEdge()
      await giveQuota(service.projectId, usageOf(service.size as Size, service.storageGb))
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
