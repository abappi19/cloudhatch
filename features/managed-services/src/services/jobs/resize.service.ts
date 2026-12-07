import type { Handler } from '@cloudhatch/jobs'
import { limits, type Size } from '@cloudhatch/managed'
import { giveQuota, negate, resizeDelta } from '../quota.service'
import { updateService } from '../services.service'
import { context } from './context.service'

/** managed.resize (state `from` and `size`): applies the size `state.size`'s CPU and memory limits, which Incus changes on the running container. */
export const resizeJob: Handler = async (job) => {
  const { service, incus } = await context(job.resourceId)
  const size = job.state.size as Size
  await incus.operations.wait((await incus.instances.update(service.id, { config: limits(size) })).id)
  await updateService(service.id, { size, status: 'available' })
  await giveQuota(service.projectId, negate(resizeDelta(job.state.from as Size, size)))
  return { done: true }
}
