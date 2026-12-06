import type { Handler } from '@cloudhatch/jobs'
import { engines, instanceSpec, type EngineName, type Size } from '@cloudhatch/managed'
import { deps } from '../deps.service'
import { credentialsOf, loadService, updateService } from '../services.service'
import { scheduleBackup } from './backup.service'
import { context, unlessMissing } from './context.service'

/** How long a new service may take to answer its health check: long enough to pull its image. */
const HEALTH_MS = 15 * 60_000

/**
 * managed.create: wait for the service it keeps its data in, create the instance from the engine's
 * image in its subnet, wait until it answers, run the engine's setup, then schedule its backups. The
 * password is unsealed in each step that needs it, never put in the job's state.
 */
export const createJob: Handler = async (job) => {
  const { service, engine, incus } = await context(job.resourceId)
  switch (job.step) {
    case 'start': {
      if (!service.linkedId) return { next: 'launch' }
      const linked = await loadService(service.linkedId)
      if (linked.status === 'available') return { next: 'launch' }
      if (linked.status !== 'creating') throw new Error(`Its database ${linked.name} is ${linked.status}`)
      return { next: 'start', delayMs: 5000 }
    }
    case 'launch': {
      if (!(await unlessMissing(() => incus.get(service.id)))) {
        const linked = service.linkedId ? await loadService(service.linkedId) : undefined
        const spec = instanceSpec(engine, {
          name: service.id,
          version: service.version,
          size: service.size as Size,
          storageGb: service.storageGb,
          nic: await deps().nic(service.projectId, service.subnetId),
          credentials: credentialsOf(service),
          linked: linked && { host: linked.endpoint!, port: engines[linked.engine as EngineName].port, credentials: credentialsOf(linked) },
        })
        await incus.wait((await incus.create(spec)).id)
      }
      return { next: 'health', state: { since: Date.now() } }
    }
    case 'health': {
      const since = job.state.since as number
      const endpoint = await incus.address(service.id)
      const { exitCode } = endpoint ? await incus.exec(service.id, engine.health(credentialsOf(service))) : { exitCode: 1 }
      if (exitCode !== 0) {
        if (Date.now() - since > HEALTH_MS) throw new Error(`${engine.title} did not answer its health check within 15 minutes`)
        return { next: 'health', delayMs: 3000 }
      }
      await updateService(service.id, { endpoint })
      return { next: 'setup' }
    }
    case 'setup': {
      if (engine.setup) await engine.setup(engine.url(credentialsOf(service), service.endpoint!), credentialsOf(service), deps().fetch ?? fetch)
      await updateService(service.id, { status: 'available' })
      if (engine.backup) await scheduleBackup(service)
      return { done: true }
    }
  }
  throw new Error(`Unknown step ${job.step}`)
}
