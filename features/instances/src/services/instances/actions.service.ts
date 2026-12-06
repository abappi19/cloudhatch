import { findInstanceType } from '@cloudhatch/feature-instance-types'
import { enqueue } from '@cloudhatch/jobs'
import type { InstanceState } from '../../db/instances.schema'
import { findInstance, moveInstance } from './instances.service'
import { releaseUsage, reserveQuota, rootDisk } from './quota.service'

export const actions = {
  start: { from: ['stopped'], to: 'pending' },
  stop: { from: ['running'], to: 'stopping' },
  reboot: { from: ['running'], to: 'rebooting' },
  terminate: { from: ['pending', 'running', 'stopped', 'failed'], to: 'shutting-down' },
} as const satisfies Record<string, { from: InstanceState[]; to: InstanceState }>
export type Action = keyof typeof actions

/** Queues `instance.<action>`. False when the instance's state doesn't allow it (start only a stopped one, and so on). */
export async function requestAction(projectId: string, id: string, action: Action, actor: string) {
  const { from, to } = actions[action]
  if (!(await moveInstance(projectId, id, from, to))) return false
  await enqueue({ kind: `instance.${action}`, resourceType: 'instance', resourceId: id, projectId, actor })
  return true
}

/** Queues `instance.resize` to `instanceType`. The instance must be stopped. Its disk grows to the new type's, never shrinks. */
export async function requestResize(projectId: string, id: string, instanceType: string, actor: string) {
  const instance = await findInstance(projectId, id)
  const next = findInstanceType(instanceType)
  if (!instance) return undefined
  if (!next) return `There is no instance type ${instanceType}`
  const now = findInstanceType(instance.instanceType)!
  if (instance.state !== 'stopped') return 'Stop the instance before resizing it'
  const rootDiskGb = Math.max(rootDisk(instance), next.diskGb)
  // A bigger type takes the difference from the quota, a smaller one gives it back.
  const more = { vcpus: next.cpus - now.cpus, memoryMb: next.memoryMb - now.memoryMb, diskGb: rootDiskGb - rootDisk(instance) }
  const over = await reserveQuota(projectId, more)
  if (over) return `The project’s ${over} quota is used up`
  if (!(await moveInstance(projectId, id, ['stopped'], 'resizing'))) {
    await releaseUsage(projectId, more)
    return 'Stop the instance before resizing it'
  }
  await releaseUsage(projectId, { vcpus: -more.vcpus, memoryMb: -more.memoryMb, diskGb: -more.diskGb })
  await enqueue({ kind: 'instance.resize', resourceType: 'instance', resourceId: id, projectId, actor, state: { instanceType, rootDiskGb } })
  return true
}
