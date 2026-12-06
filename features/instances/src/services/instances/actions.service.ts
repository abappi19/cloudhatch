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

/**
 * Queues `instance.resize` to another type, a bigger root disk, or both. A new type needs the instance
 * stopped; a disk alone grows while it runs. The disk grows to at least the new type's, and never shrinks.
 */
export async function requestResize(projectId: string, id: string, change: { instanceType?: string; rootDiskGb?: number }, actor: string) {
  const instance = await findInstance(projectId, id)
  if (!instance) return undefined
  const instanceType = change.instanceType ?? instance.instanceType
  const next = findInstanceType(instanceType)
  if (!next) return `There is no instance type ${instanceType}`
  const now = findInstanceType(instance.instanceType)!
  if (change.rootDiskGb !== undefined && change.rootDiskGb < rootDisk(instance)) return `The root disk is ${rootDisk(instance)} GB and can only grow`
  const from = instanceType === instance.instanceType ? (['stopped', 'running'] as const) : (['stopped'] as const)
  if (!(from as readonly string[]).includes(instance.state)) return 'Stop the instance before resizing it'
  const rootDiskGb = Math.max(change.rootDiskGb ?? rootDisk(instance), next.diskGb)
  // A bigger type takes the difference from the quota now; the job gives back what a smaller one frees once
  // it's done, or what this took if it fails.
  const more = { vcpus: next.cpus - now.cpus, memoryMb: next.memoryMb - now.memoryMb, diskGb: rootDiskGb - rootDisk(instance) }
  const over = await reserveQuota(projectId, more)
  if (over) return `The project’s ${over} quota is used up`
  if (!(await moveInstance(projectId, id, from, 'resizing'))) {
    await releaseUsage(projectId, more)
    return 'Stop the instance before resizing it'
  }
  await enqueue({
    kind: 'instance.resize',
    resourceType: 'instance',
    resourceId: id,
    projectId,
    actor,
    state: { instanceType, rootDiskGb, more, after: instance.state },
  })
  return true
}
