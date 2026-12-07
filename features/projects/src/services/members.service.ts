import { and, eq } from 'drizzle-orm'
import { db } from '@cloudhatch/db'
import { listAccessKeys, projectMembers, users, type Role } from '@cloudhatch/feature-iam'

export const listMembers = (projectId: string) =>
  db
    .select({ userId: projectMembers.userId, username: users.username, role: projectMembers.role, createdAt: projectMembers.createdAt })
    .from(projectMembers)
    .innerJoin(users, eq(users.id, projectMembers.userId))
    .where(eq(projectMembers.projectId, projectId))
    .orderBy(users.username)

/** Gives a user a role on a project, replacing the one they had. False when there is no such user, or it is another project's service account. */
export async function setMember(projectId: string, userId: string, role: Role) {
  const [user] = await db.select({ projectId: users.projectId }).from(users).where(eq(users.id, userId))
  if (!user || (user.projectId && user.projectId !== projectId)) return false
  await db
    .insert(projectMembers)
    .values({ projectId, userId, role })
    .onConflictDoUpdate({ target: [projectMembers.projectId, projectMembers.userId], set: { role } })
  return true
}

/** What other features take away when a user leaves a project, by the user's access keys, such as bucket grants. They push one in. */
export const memberLeft: ((projectId: string, accessKeyIds: string[]) => Promise<void>)[] = []

export async function removeMember(projectId: string, userId: string) {
  const gone = await db
    .delete(projectMembers)
    .where(and(eq(projectMembers.projectId, projectId), eq(projectMembers.userId, userId)))
    .returning({ userId: projectMembers.userId })
  if (!gone.length) return false
  const keys = (await listAccessKeys(userId)).map((k) => k.id)
  for (const hook of memberLeft) await hook(projectId, keys)
  return true
}
