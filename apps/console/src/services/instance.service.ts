import type { LaunchValues } from '../schemas/launch-instance.schema'
import type { Instance } from '../types/resource.type'
import { http } from './api.service'

export type InstanceAction = 'start' | 'stop' | 'reboot'

/** Launches a VM. Empty choices are left out, so the API uses its defaults. */
export const launchInstance = (project: string, { vpc: _, ...values }: LaunchValues) =>
  http<Instance>('POST', `/v1/projects/${project}/instances`, Object.fromEntries(Object.entries(values).filter(([, v]) => v)))

/** Starts, stops or reboots; the instance's state moves on as the job runs. */
export const runInstanceAction = (project: string, id: string, action: InstanceAction) =>
  http<Instance>('POST', `/v1/projects/${project}/instances/${id}/${action}`)
