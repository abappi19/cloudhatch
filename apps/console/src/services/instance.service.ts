import { inProject } from '../queries/resource.query'
import type { LaunchValues } from '../schemas/launch-instance.schema'
import { ok } from './api.service'

export type InstanceAction = 'start' | 'stop' | 'reboot'

/** Launches a VM. Empty choices are left out, so the API uses its defaults. */
export const launchInstance = (project: string, { vpc: _, keyPairId, subnetId, userData, ...values }: LaunchValues) =>
  ok(
    inProject(project).instances.post({
      ...values,
      kind: 'vm',
      ...(keyPairId && { keyPairId }),
      ...(subnetId && { subnetId }),
      ...(userData && { userData }),
    }),
  )

/** Starts, stops or reboots; the instance's state moves on as the job runs. */
export const runInstanceAction = (project: string, id: string, action: InstanceAction) => ok(inProject(project).instances({ id })({ action }).post())
