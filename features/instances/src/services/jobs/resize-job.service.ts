import { findInstanceType } from '@cloudhatch/feature-instance-types'
import type { Handler } from '@cloudhatch/jobs'
import { setInstance } from '../instances/instances.service'
import { POLL_MS, onNode, settled } from './steps.service'

/** `instance.resize`: set the stopped instance's CPU and memory limits and grow its root disk (`start`), wait (`wait`), save the type. */
export const resizeInstance: Handler = (job) =>
  onNode(job, async (instance, incus) => {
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
    await setInstance(instance.id, { state: 'stopped', instanceType: type.name, rootDiskGb })
    return { done: true }
  })
