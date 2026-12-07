import { and, eq, notInArray } from 'drizzle-orm'
import { db } from '@cloudhatch/db'
import { findInstanceType } from '@cloudhatch/feature-instance-types'
import { registerProjectHooks } from '@cloudhatch/feature-projects'
import { enqueue } from '@cloudhatch/jobs'
import { instances } from '../db/instances.schema'
import { instanceUsage, rootDisk } from './instances/quota.service'

const live = (projectId: string) =>
  db
    .select()
    .from(instances)
    .where(and(eq(instances.projectId, projectId), notInArray(instances.state, ['shutting-down', 'terminated'])))

/**
 * Terminates every instance of a deleted project, each by its job, queued behind whatever job it has. Safe
 * to run twice: the second run finds them shutting down.
 */
export async function terminateProjectInstances(projectId: string) {
  for (const instance of await live(projectId)) {
    await db.update(instances).set({ state: 'shutting-down' }).where(eq(instances.id, instance.id))
    await enqueue({ kind: 'instance.terminate', resourceType: 'instance', resourceId: instance.id, projectId, actor: 'system' })
  }
}

/** The quota the project's instances hold: every one not yet terminated. */
export async function instancesQuotaUsage(projectId: string) {
  const used = { instances: 0, vcpus: 0, memoryMb: 0, diskGb: 0 }
  for (const instance of await db
    .select()
    .from(instances)
    .where(and(eq(instances.projectId, projectId), notInArray(instances.state, ['terminated'])))) {
    const usage = instanceUsage(findInstanceType(instance.instanceType)!, rootDisk(instance))
    for (const key of Object.keys(used) as (keyof typeof used)[]) used[key] += usage[key] ?? 0
  }
  return used
}

registerProjectHooks({ name: 'instances', onProjectDelete: terminateProjectInstances, countUsage: instancesQuotaUsage })
