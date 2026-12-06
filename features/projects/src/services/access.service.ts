import { and, eq } from 'drizzle-orm'
import { db } from '@cloudhatch/db'
import { isClusterAdmin, type Principal } from '@cloudhatch/core/middlewares/guard'
import { projectMembers } from '@cloudhatch/feature-iam'
import { minRole, rank } from '../consts/permissions.const'
import { getProject } from './projects.service'

/** The caller's role on a project, or undefined. Cluster admins have no binding; `can` lets them through. */
export const roleOn = async (principal: Principal | null, projectId: string) => {
  if (principal?.kind !== 'user') return undefined
  const [member] = await db
    .select({ role: projectMembers.role })
    .from(projectMembers)
    .where(and(eq(projectMembers.projectId, projectId), eq(projectMembers.userId, principal.id)))
  return member?.role
}

/**
 * Whether the caller may do `action` on a project: the one check every feature makes before a change.
 * A deleted project allows nothing, not even to a cluster admin. Routes use `projectScope`, which calls this.
 */
export async function can(principal: Principal | null, projectId: string, action: string) {
  if (!(await getProject(projectId))) return false
  if (isClusterAdmin(principal)) return true
  const role = await roleOn(principal, projectId)
  return role !== undefined && rank[role] >= rank[minRole(action)]
}
