import type { Handler } from '@cloudhatch/jobs'
import type { InstanceState } from '../../db/instances.schema'
import { getInstance, setInstance } from '../instances/instances.service'
import { markTerminated } from '../instances/quota.service'
import { POLL_MS, ended, incusInstance, onNode, settled } from './steps.service'

/** `instance.start`, `stop` and `reboot`: ask Incus (`start`), wait for it (`wait`), then save the new state. */
const power =
  (action: 'start' | 'stop' | 'restart', ends: InstanceState): Handler =>
  (job) =>
    onNode(job, async (instance, incus) => {
      if (job.step === 'start') {
        const status = (await incusInstance(incus, instance.id))?.status
        if (action !== 'restart' && status === (action === 'start' ? 'Running' : 'Stopped')) return { next: 'wait', state: {} } // done before a crash
        const operation = await incus.instances.setState(instance.id, { action, timeout: 60 })
        return { next: 'wait', state: { operation: operation.id } }
      }
      if (!(await settled(incus, job))) return { next: 'wait', delayMs: POLL_MS }
      await ended(incus, instance.id, ends === 'running' ? 'Running' : 'Stopped')
      await setInstance(instance.id, { state: ends })
      return { done: true }
    })

/**
 * `instance.terminate`: stop it at once (`start`), delete it from Incus (`delete`), then mark it terminated
 * (`gone`). The row stays, as terminated, for the console and the activity log.
 */
const terminate: Handler = async (job) => {
  const instance = await getInstance(job.resourceId)
  if (!instance) return { done: true }
  if (!instance.nodeId) {
    await markTerminated(instance.id)
    return { done: true }
  }
  return onNode(job, async (instance, incus) => {
    if (job.step === 'start') {
      const status = (await incusInstance(incus, instance.id))?.status
      if (status !== 'Running') return { next: 'delete', state: {} }
      return { next: 'delete', state: { operation: (await incus.instances.setState(instance.id, { action: 'stop', force: true })).id } }
    }
    if (!(await settled(incus, job))) return { next: job.step, delayMs: POLL_MS }
    if (job.step === 'delete' && (await incusInstance(incus, instance.id)))
      return { next: 'gone', state: { operation: (await incus.instances.delete(instance.id)).id } }
    await markTerminated(instance.id)
    return { done: true }
  })
}

export const powerJobs = {
  'instance.start': power('start', 'running'),
  'instance.stop': power('stop', 'stopped'),
  'instance.reboot': power('restart', 'running'),
  'instance.terminate': terminate,
}
