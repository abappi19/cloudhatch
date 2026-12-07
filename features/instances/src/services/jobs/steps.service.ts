import { incusFor } from '@cloudhatch/feature-nodes'
import { type Incus, IncusError } from '@cloudhatch/incus'
import type { Job, Step } from '@cloudhatch/jobs'
import { type Instance, getInstance, setInstance } from '../instances/instances.service'

/** Polls a running operation again after this long, without holding the job. */
export const POLL_MS = 2000

/**
 * Whether the Incus operation the last step saved in `state.operation` has ended (true when there was none).
 * Throws if it failed. Incus forgets an ended operation 5 s later, and a retry after a failure reads it after
 * that: the 404 then counts as ended, and `ended` checks what state it left the instance in.
 */
export async function settled(incus: Incus, job: Job) {
  if (!job.state.operation) return true
  try {
    return (await incus.operations.wait(String(job.state.operation), 20)).status !== 'Running'
  } catch (error) {
    if (error instanceof IncusError && error.code === 404) return true
    throw error
  }
}

/** Throws unless Incus has the instance in `status`, as an operation that ended well leaves it. */
export async function ended(incus: Incus, id: string, status: 'Running' | 'Stopped') {
  const found = (await incusInstance(incus, id))?.status
  if (found !== status) throw new Error(`Incus ended the operation but the instance is ${found ?? 'missing'}, not ${status}`)
}

/** The Incus instance, or undefined when Incus has none by that name. */
export async function incusInstance(incus: Incus, id: string) {
  try {
    return await incus.instances.get(id)
  } catch (error) {
    if (error instanceof IncusError && error.code === 404) return undefined
    throw error
  }
}

/**
 * Runs a step of the job on the instance's node. When it throws on the job's last attempt, the instance
 * takes the state Incus reports (running or stopped), or `failed` when that can't be read either.
 */
export async function onNode(job: Job, step: (instance: Instance & { nodeId: string }, incus: Incus) => Promise<Step>): Promise<Step> {
  const instance = await getInstance(job.resourceId)
  if (!instance?.nodeId) return { done: true }
  const incus = incusFor(instance.projectId, instance.nodeId)
  try {
    return await step({ ...instance, nodeId: instance.nodeId }, incus)
  } catch (error) {
    if (job.attempts + 1 >= job.maxAttempts) {
      const status = await incusInstance(incus, instance.id).then(
        (i) => i?.status,
        () => undefined,
      )
      await setInstance(instance.id, { state: status === 'Running' ? 'running' : status === 'Stopped' ? 'stopped' : 'failed' })
    }
    throw error
  }
}
