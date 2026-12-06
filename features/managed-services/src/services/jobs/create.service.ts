import type { Handler } from '@cloudhatch/jobs'
import { engines, instanceSpec, type EngineContext, type EngineName, type RestoreFrom, type Size } from '@cloudhatch/managed'
import { bucketName } from '../bucket.service'
import { chooseNode } from '../placement.service'
import { deps } from '../deps.service'
import { credentialsOf, loadService, updateService } from '../services.service'
import { scheduleBackup } from './backup.service'
import { context, unlessMissing } from './context.service'
import { runText } from './exec.service'
import { tokenAuthOf } from '../registry/token.service'

/** How long a new service may take to answer its health check: long enough to pull its image. */
const HEALTH_MS = 15 * 60_000

/**
 * managed.create: wait for the service it keeps its data in, place it on a node, create the instance from
 * the engine's image in its subnet, wait until it answers, run the engine's setup, then schedule its backups. The
 * password is read from the project's secrets in each step that needs it, never put in the job's state.
 */
export const createJob: Handler = async (job) => {
  const { service, engine, incus } = await context(job.resourceId)
  switch (job.step) {
    case 'start': {
      const linked = service.linkedId ? await loadService(service.linkedId) : undefined
      if (linked && linked.status === 'creating') return { next: 'start', delayMs: 5000 }
      if (linked && linked.status !== 'available') throw new Error(`Its database ${linked.name} is ${linked.status}`)
      if (!service.nodeId) {
        const nodeId = await chooseNode(service.size as Size, service.storageGb)
        if (!nodeId) throw new Error('No node has room for it')
        await updateService(service.id, { nodeId })
      }
      return { next: 'launch' }
    }
    case 'launch': {
      // What the engine asks for: the token service's key, its own bucket.
      const contextOf = async (): Promise<EngineContext> => ({
        serviceId: service.id,
        tokenAuth: engine.tokenAuth ? await tokenAuthOf(service, job.state.realm as string) : undefined,
        s3: engine.objectStorage ? await deps().serviceBucket.grant(service.projectId, bucketName(service, engine)) : undefined,
        restoreFrom: job.state.restoreFrom as RestoreFrom | undefined,
      })
      const instance = await unlessMissing(() => incus.instances.get(service.id))
      if (!instance) {
        const linked = service.linkedId ? await loadService(service.linkedId) : undefined
        const spec = instanceSpec(engine, {
          name: service.id,
          version: service.version,
          size: service.size as Size,
          storageGb: service.storageGb,
          nic: await deps().nic(service.projectId, service.subnetId),
          credentials: await credentialsOf(service),
          linked: linked && { host: linked.endpoint!, port: engines[linked.engine as EngineName].port, credentials: await credentialsOf(linked) },
          context: await contextOf(),
        })
        // An engine with files starts once they are in.
        await incus.operations.wait((await incus.instances.create({ ...spec, start: !engine.files })).id)
      }
      if (engine.files && instance?.status !== 'Running') {
        for (const [path, content] of Object.entries(engine.files(await credentialsOf(service), await contextOf())))
          await incus.instances.push(service.id, path, content)
        await incus.operations.wait((await incus.instances.setState(service.id, { action: 'start' })).id)
      }
      return { next: 'health', state: { since: Date.now() } }
    }
    case 'health': {
      const since = job.state.since as number
      const state = await incus.instances.state(service.id)
      const endpoint = state.network?.eth0?.addresses.find((a) => a.family === 'inet')?.address
      const { exitCode } = endpoint ? await runText(incus, service.id, engine.health(await credentialsOf(service))) : { exitCode: 1 }
      if (exitCode !== 0) {
        if (Date.now() - since > HEALTH_MS) throw new Error(`${engine.title} did not answer its health check within 15 minutes`)
        return { next: 'health', delayMs: 3000 }
      }
      await updateService(service.id, { endpoint })
      return { next: 'setup' }
    }
    case 'setup': {
      for (const command of engine.afterStart?.(await credentialsOf(service)) ?? []) {
        const { exitCode } = await runText(incus, service.id, command)
        if (exitCode !== 0) throw new Error(`${command.command.slice(0, 4).join(' ')} exited with ${exitCode}`)
      }
      if (engine.setup) await engine.setup(engine.url(await credentialsOf(service), service.endpoint!), await credentialsOf(service), deps().fetch ?? fetch)
      await updateService(service.id, { status: 'available' })
      if (engine.backup) await scheduleBackup(service)
      return { done: true }
    }
  }
  throw new Error(`Unknown step ${job.step}`)
}
