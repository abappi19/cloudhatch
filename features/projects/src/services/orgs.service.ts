import { and, eq, inArray, isNull } from 'drizzle-orm'
import { db } from '@cloudhatch/db'
import { orgs, projects } from '@cloudhatch/db/schema/orgs.schema'
import { isClusterAdmin, type Principal } from '@cloudhatch/core/middlewares/guard'
import { projectMembers } from '@cloudhatch/feature-iam'

// A user who isn't a cluster admin sees the orgs they have a project role in.
const visibleOrgIds = (userId: string) =>
  db
    .selectDistinct({ id: projects.orgId })
    .from(projects)
    .innerJoin(projectMembers, eq(projectMembers.projectId, projects.id))
    .where(and(eq(projectMembers.userId, userId), isNull(projects.deletedAt)))

export const listOrgs = (principal: Principal | null) =>
  db
    .select()
    .from(orgs)
    .where(and(isNull(orgs.deletedAt), isClusterAdmin(principal) ? undefined : inArray(orgs.id, visibleOrgIds(principal?.id ?? ''))))
    .orderBy(orgs.name)

export const getOrg = async (principal: Principal | null, id: string) => (await listOrgs(principal)).find((org) => org.id === id)

/** Creates an org, or returns undefined when the name is taken. */
export const createOrg = async (name: string) => (await db.insert(orgs).values({ name }).onConflictDoNothing().returning())[0]

/** Renames an org: undefined when there is none, `taken` when the name is. */
export async function renameOrg(id: string, name: string) {
  const [clash] = await db.select({ id: orgs.id }).from(orgs).where(eq(orgs.name, name))
  if (clash && clash.id !== id) return 'taken' as const
  return (
    await db
      .update(orgs)
      .set({ name })
      .where(and(eq(orgs.id, id), isNull(orgs.deletedAt)))
      .returning()
  )[0]
}

/** Soft-deletes an org with no live projects: undefined when there is none, `not-empty` when it has projects. */
export async function deleteOrg(id: string) {
  const [project] = await db
    .select({ id: projects.id })
    .from(projects)
    .where(and(eq(projects.orgId, id), isNull(projects.deletedAt)))
    .limit(1)
  if (project) return 'not-empty' as const
  return (
    await db
      .update(orgs)
      .set({ deletedAt: new Date() })
      .where(and(eq(orgs.id, id), isNull(orgs.deletedAt)))
      .returning()
  )[0]
}
