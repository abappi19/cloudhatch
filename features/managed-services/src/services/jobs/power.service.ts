import type { Handler } from '@cloudhatch/jobs'
import { updateService } from '../services.service'
import { context } from './context.service'

/** managed.start and managed.stop: Incus starts or stops the instance; its data stays. */
const power =
  (action: 'start' | 'stop'): Handler =>
  async (job) => {
    const { service, incus } = await context(job.resourceId)
    await incus.operations.wait((await incus.instances.setState(service.id, { action, timeout: 30 })).id)
    await updateService(service.id, { status: action === 'start' ? 'available' : 'stopped' })
    return { done: true }
  }

export const startJob = power('start')
export const stopJob = power('stop')
