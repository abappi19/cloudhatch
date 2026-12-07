import { and, eq } from 'drizzle-orm'
import { db } from '@cloudhatch/db'
import { createServiceAccount, projectMembers, users, type Role } from '@cloudhatch/feature-iam'
import { setMember } from './members.service'

const columns = { id: users.id, username: users.username, role: projectMembers.role, createdAt: users.createdAt }
const select = () =>
  db
    .select(columns)
    .from(users)
    .innerJoin(projectMembers, and(eq(projectMembers.userId, users.id), eq(projectMembers.projectId, users.projectId)))

export const listServiceAccounts = (projectId: string) => select().where(eq(users.projectId, projectId)).orderBy(users.username)

export const getServiceAccount = async (projectId: string, id: string) => (await select().where(and(eq(users.projectId, projectId), eq(users.id, id))))[0]

/** Creates a service account with a role on its project, or returns undefined when the project has one by that name. */
export async function addServiceAccount(projectId: string, name: string, role: Role) {
  const account = await createServiceAccount(projectId, name)
  if (!account) return undefined
  await setMember(projectId, account.id, role)
  return { id: account.id, username: account.username, role, createdAt: account.createdAt }
}
