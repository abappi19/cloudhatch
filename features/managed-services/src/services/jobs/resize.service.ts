import type { Handler } from '@cloudhatch/jobs'
import { limits, type Size } from '@cloudhatch/managed'
import { updateService } from '../services.service'
import { context } from './context.service'

/** managed.resize: applies the size `state.size`'s CPU and memory limits, which Incus changes on the running container. */
export const resizeJob: Handler = async (job) => {
  const { service, incus } = await context(job.resourceId)
  const size = job.state.size as Size
  await incus.wait((await incus.update(service.id, limits(size))).id)
  await updateService(service.id, { size, status: 'available' })
  return { done: true }
}
