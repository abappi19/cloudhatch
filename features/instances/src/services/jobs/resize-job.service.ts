import { and, eq } from 'drizzle-orm'
import { db } from '@cloudhatch/db'
import { findInstanceType } from '@cloudhatch/feature-instance-types'
import type { Handler } from '@cloudhatch/jobs'
import { instances } from '../../db/instances.schema'
import { releaseUsage } from '../instances/quota.service'
import { POLL_MS, onNode, settled } from './steps.service'

type Usage = { vcpus: number; memoryMb: number; diskGb: number }

/**
 * `instance.resize`: set the instance's CPU and memory limits and grow its root disk (`start`), wait (`wait`),
 * save the type and the state it had (stopped, or running for a disk alone) and give back the quota a smaller type frees. When it fails for good, it gives back
 * what its request took for a bigger one.
 */
export const resizeInstance: Handler = async (job) => {
  const more = job.state.more as Usage
  try {
    return await onNode(job, async (instance, incus) => {
      const type = findInstanceType(String(job.state.instanceType))!
      const rootDiskGb = Number(job.state.rootDiskGb)
      if (job.step === 'start') {
        const { devices } = await incus.instances.get(instance.id)
        const operation = await incus.instances.update(instance.id, {
          config: { 'limits.cpu': String(type.cpus), 'limits.memory': `${type.memoryMb}MiB` },
          devices: { root: { ...devices.root, size: `${rootDiskGb}GiB` } },
        })
        return { next: 'wait', state: { ...job.state, operation: operation.id } }
      }
      if (!(await settled(incus, job))) return { next: 'wait', delayMs: POLL_MS }
      // Only the run that moves it out of `resizing` gives quota back, so a rerun after a crash doesn't.
      const [saved] = await db
        .update(instances)
        .set({ state: (job.state.after as 'stopped' | 'running' | undefined) ?? 'stopped', instanceType: type.name, rootDiskGb })
        .where(and(eq(instances.id, instance.id), eq(instances.state, 'resizing')))
        .returning()
      if (saved) await releaseUsage(instance.projectId, { vcpus: -more.vcpus, memoryMb: -more.memoryMb, diskGb: -more.diskGb })
      return { done: true }
    })
  } catch (error) {
    if (job.attempts + 1 >= job.maxAttempts && job.projectId) await releaseUsage(job.projectId, more)
    throw error
  }
}
