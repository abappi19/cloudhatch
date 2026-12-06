import { and, eq, inArray } from 'drizzle-orm'
import { db } from '@cloudhatch/db'
import { projects } from '@cloudhatch/db/schema/orgs.schema'
import { isClusterAdmin, type Principal } from '@cloudhatch/core/middlewares/guard'
import { projectMembers } from '@cloudhatch/feature-iam'

/** The projects the caller can see, in one org or all: every one for a cluster admin, else those they have a role in. */
export const listProjects = (principal: Principal | null, orgId?: string) =>
  db
    .select()
    .from(projects)
    .where(
      and(
        orgId ? eq(projects.orgId, orgId) : undefined,
        isClusterAdmin(principal)
          ? undefined
          : inArray(
              projects.id,
              db
                .select({ id: projectMembers.projectId })
                .from(projectMembers)
                .where(eq(projectMembers.userId, principal?.id ?? '')),
            ),
      ),
    )
    .orderBy(projects.name)

export const getProject = async (id: string) => (await db.select().from(projects).where(eq(projects.id, id)))[0]

/** Creates a project in an org, or returns undefined when the org already has one by that name. */
export const createProject = async (orgId: string, name: string) => (await db.insert(projects).values({ orgId, name }).onConflictDoNothing().returning())[0]

/** Renames a project: undefined when there is none, `taken` when its org has one by that name. */
export async function renameProject(id: string, name: string) {
  const project = await getProject(id)
  if (!project) return undefined
  const [clash] = await db
    .select({ id: projects.id })
    .from(projects)
    .where(and(eq(projects.orgId, project.orgId), eq(projects.name, name)))
  if (clash && clash.id !== id) return 'taken' as const
  return (await db.update(projects).set({ name }).where(eq(projects.id, id)).returning())[0]
}
