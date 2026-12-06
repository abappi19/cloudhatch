import { db } from '@cloudhatch/db'
import { projectQuotas, type QuotaResource } from '../db/projects.schema'
import { projectHooks } from './project-hooks.service'
import { listQuotas } from './quotas.service'

/** Recounts a project's quota use from the features that count it, replacing the running totals they report on. */
export async function reconcileQuotas(projectId: string) {
  const totals: Partial<Record<QuotaResource, number>> = {}
  for (const hooks of projectHooks) {
    for (const [resource, amount] of Object.entries((await hooks.countUsage?.(projectId)) ?? {}) as [QuotaResource, number][]) {
      totals[resource] = (totals[resource] ?? 0) + amount
    }
  }
  for (const [resource, used] of Object.entries(totals) as [QuotaResource, number][]) {
    await db
      .insert(projectQuotas)
      .values({ projectId, resource, used })
      .onConflictDoUpdate({ target: [projectQuotas.projectId, projectQuotas.resource], set: { used } })
  }
  return listQuotas(projectId)
}
