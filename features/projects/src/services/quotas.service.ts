import { and, eq, isNull, or, sql } from 'drizzle-orm'
import { db } from '@cloudhatch/db'
import { projectQuotas, quotaResources, type QuotaResource } from '../db/projects.schema'
import { getProject } from './projects.service'

const key = (projectId: string, resource: QuotaResource) => and(eq(projectQuotas.projectId, projectId), eq(projectQuotas.resource, resource))

/**
 * Takes `amount` of a project's quota before a feature makes something: true when it fits (and is now
 * counted as used), false when it would pass the limit or the project is deleted. Call `releaseQuota`
 * with the same amount when the thing is deleted, or when making it fails.
 * `if (!(await checkQuota(projectId, 'vcpus', type.vcpus))) return status(403, …)`
 */
export async function checkQuota(projectId: string, resource: QuotaResource, amount: number) {
  if (!(await getProject(projectId))) return false
  await db.insert(projectQuotas).values({ projectId, resource }).onConflictDoNothing()
  // One update checks and counts, so two requests can't both take the last of a quota.
  const taken = await db
    .update(projectQuotas)
    .set({ used: sql`${projectQuotas.used} + ${amount}` })
    .where(and(key(projectId, resource), or(isNull(projectQuotas.limit), sql`${projectQuotas.used} + ${amount} <= ${projectQuotas.limit}`)))
    .returning({ used: projectQuotas.used })
  return taken.length > 0
}

/** Gives back `amount` that `checkQuota` took. */
export const releaseQuota = (projectId: string, resource: QuotaResource, amount: number) =>
  db
    .update(projectQuotas)
    .set({ used: sql`max(${projectQuotas.used} - ${amount}, 0)` })
    .where(key(projectId, resource))

/** Every resource's limit (null for none) and use. */
export async function listQuotas(projectId: string) {
  const rows = await db.select().from(projectQuotas).where(eq(projectQuotas.projectId, projectId))
  return quotaResources.map((resource) => {
    const row = rows.find((r) => r.resource === resource)
    return { resource, limit: row?.limit ?? null, used: row?.used ?? 0 }
  })
}

/** Sets a limit; null removes it. A limit below what is in use stops new use without touching what exists. */
export const setQuota = (projectId: string, resource: QuotaResource, limit: number | null) =>
  db
    .insert(projectQuotas)
    .values({ projectId, resource, limit })
    .onConflictDoUpdate({ target: [projectQuotas.projectId, projectQuotas.resource], set: { limit } })
