import { and, eq, notInArray } from 'drizzle-orm'
import { db } from '@cloudhatch/db'
import type { ProjectHooks } from '@cloudhatch/feature-projects'
import type { Size } from '@cloudhatch/managed'
import { analyticsSites, managedServices } from '../db/managed-services.schema'
import { usageOf } from './quota.service'
import { queueJob } from './services.service'

const live = (projectId: string) => and(eq(managedServices.projectId, projectId), notInArray(managedServices.status, ['deleting', 'deleted']))

/** What the projects feature runs for managed services: delete them all with a deleted project, and count their quota use. */
export const managedProjectHooks: ProjectHooks = {
  name: 'managed-services',
  // Queues a delete, without a final backup, for every service not already going; a running job finishes first.
  async onProjectDelete(projectId) {
    await db.delete(analyticsSites).where(eq(analyticsSites.projectId, projectId))
    const going = await db.update(managedServices).set({ status: 'deleting' }).where(live(projectId)).returning()
    for (const service of going) await queueJob(service, 'delete', 'system', { skipFinalBackup: true })
  },
  async countUsage(projectId) {
    const services = await db
      .select()
      .from(managedServices)
      .where(and(eq(managedServices.projectId, projectId), notInArray(managedServices.status, ['deleted'])))
    const total = { instances: 0, vcpus: 0, memoryMb: 0, diskGb: 0 }
    for (const s of services) for (const [key, amount] of Object.entries(usageOf(s.size as Size, s.storageGb))) total[key as keyof typeof total] += amount
    return total
  },
}
