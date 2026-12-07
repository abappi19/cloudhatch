import { inProject } from '../queries/resource.query'
import type { LaunchValues } from '../schemas/launch-instance.schema'
import { ok } from './api.service'

export type InstanceAction = 'start' | 'stop' | 'reboot'

/** Launches a VM. Empty choices are left out, so the API uses its defaults. */
export const launchInstance = (project: string, { vpc: _, keyPairId, subnetId, securityGroupIds, userData, ...values }: LaunchValues) =>
  ok(
    inProject(project).instances.post({
      ...values,
      kind: 'vm',
      ...(keyPairId && { keyPairId }),
      ...(subnetId && { subnetId }),
      ...(subnetId && securityGroupIds.length > 0 && { securityGroupIds }),
      ...(userData && { userData }),
    }),
  )

/** Starts, stops or reboots; the instance's state moves on as the job runs. */
export const runInstanceAction = (project: string, id: string, action: InstanceAction) => ok(inProject(project).instances({ id })({ action }).post())

/** Grows the root disk, in GB; the instance can keep running. */
/** Another instance type, for a stopped instance. */
export const changeInstanceType = (project: string, id: string, instanceType: string) => ok(inProject(project).instances({ id }).patch({ instanceType }))

export const growRootDisk = (project: string, id: string, rootDiskGb: number) => ok(inProject(project).instances({ id }).patch({ rootDiskGb }))

/** Attaches a volume on the instance's node to it. */
export const attachVolume = (project: string, volume: string, instanceId: string) => ok(inProject(project).volumes({ volume }).attach.post({ instanceId }))

/** Points an elastic IP at the instance's private address in its subnet. */
export const associateElasticIp = (project: string, eip: string, instance: { id: string; subnetId: string; privateIp: string }) =>
  ok(inProject(project)['elastic-ips']({ eip }).association.put({ subnetId: instance.subnetId, privateAddress: instance.privateIp, instanceId: instance.id }))
