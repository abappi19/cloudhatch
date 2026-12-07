import { and, eq, ne } from 'drizzle-orm'
import { db } from '@cloudhatch/db'
import { type InstanceType, findInstanceType } from '@cloudhatch/feature-instance-types'
import { type QuotaResource, checkQuota, releaseQuota } from '@cloudhatch/feature-projects'
import { instances } from '../../db/instances.schema'

type Usage = Partial<Record<QuotaResource, number>>

/** An instance's root disk in GB: what it launched with, or its type's for one from before that was saved. */
export const rootDisk = (instance: { instanceType: string; rootDiskGb: number | null }) =>
  instance.rootDiskGb ?? findInstanceType(instance.instanceType)!.diskGb

/** What one instance of `type` with a `diskGb` root disk counts against its project's quota, from launch until it is terminated. */
export const instanceUsage = (type: InstanceType, diskGb: number): Usage => ({ instances: 1, vcpus: type.cpus, memoryMb: type.memoryMb, diskGb })

/** Takes each positive amount of the quota. Returns the first resource that doesn't fit, having given back what it took. */
export async function reserveQuota(projectId: string, usage: Usage) {
  const taken: Usage = {}
  for (const [resource, amount] of Object.entries(usage) as [QuotaResource, number][]) {
    if (amount <= 0) continue
    if (!(await checkQuota(projectId, resource, amount))) {
      await releaseUsage(projectId, taken)
      return resource
    }
    taken[resource] = amount
  }
  return undefined
}

/** Gives back each positive amount. */
export async function releaseUsage(projectId: string, usage: Usage) {
  for (const [resource, amount] of Object.entries(usage) as [QuotaResource, number][]) if (amount > 0) await releaseQuota(projectId, resource, amount)
}

/** What a feature frees once an instance is terminated, such as a volume attached to it. Features push one in. */
export const terminationHooks: ((instanceId: string) => Promise<void>)[] = []

/**
 * Marks the instance terminated, gives its quota back and runs the termination hooks, once: a step run again
 * after a crash finds it terminated already.
 */
export async function markTerminated(id: string) {
  const [gone] = await db
    .update(instances)
    .set({ state: 'terminated' })
    .where(and(eq(instances.id, id), ne(instances.state, 'terminated')))
    .returning()
  if (!gone) return
  await releaseUsage(gone.projectId, instanceUsage(findInstanceType(gone.instanceType)!, rootDisk(gone)))
  for (const hook of terminationHooks) await hook(id)
}
