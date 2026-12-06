import { eq, inArray } from 'drizzle-orm'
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
    .where(eq(projectMembers.userId, userId))

export const listOrgs = (principal: Principal | null) =>
  db
    .select()
    .from(orgs)
    .where(isClusterAdmin(principal) ? undefined : inArray(orgs.id, visibleOrgIds(principal?.id ?? '')))
    .orderBy(orgs.name)

export const getOrg = async (principal: Principal | null, id: string) => (await listOrgs(principal)).find((org) => org.id === id)

/** Creates an org, or returns undefined when the name is taken. */
export const createOrg = async (name: string) => (await db.insert(orgs).values({ name }).onConflictDoNothing().returning())[0]

/** Renames an org: undefined when there is none, `taken` when the name is. */
export async function renameOrg(id: string, name: string) {
  const [clash] = await db.select({ id: orgs.id }).from(orgs).where(eq(orgs.name, name))
  if (clash && clash.id !== id) return 'taken' as const
  return (await db.update(orgs).set({ name }).where(eq(orgs.id, id)).returning())[0]
}
