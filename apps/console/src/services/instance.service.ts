import type { LaunchValues } from '../schemas/launch-instance.schema'
import type { Instance } from '../types/resource.type'
import { http } from './api.service'

export type InstanceAction = 'start' | 'stop' | 'reboot'

export const launchInstance = (project: string, values: LaunchValues) => http<Instance>('POST', `/v1/projects/${project}/instances`, values)

/** Starts, stops or reboots; the instance's status moves on as the job runs. */
export const runInstanceAction = (project: string, id: string, action: InstanceAction) =>
  http<Instance>('POST', `/v1/projects/${project}/instances/${id}/${action}`)
