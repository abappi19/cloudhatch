import { randomBytes } from 'node:crypto'
import { eq, isNull } from 'drizzle-orm'
import { db } from '@cloudhatch/db'
import { accessKeys, users } from '../db/iam.schema'
import { afterAccessKeysDeleted } from './credentials.service'

/** What the API shows of a user: never the password hash or TOTP secret. */
export const publicUser = {
  id: users.id,
  username: users.username,
  admin: users.admin,
  totpEnabled: users.totpEnabled,
  projectId: users.projectId,
  createdAt: users.createdAt,
}

/** Creates a user, or returns undefined when the username is taken. */
export async function createUser(input: { username: string; password: string; admin?: boolean }) {
  const passwordHash = await Bun.password.hash(input.password, 'argon2id')
  const [user] = await db
    .insert(users)
    .values({ username: input.username, passwordHash, admin: input.admin ?? false })
    .onConflictDoNothing()
    .returning(publicUser)
  return user
}

/** Creates a project's service account, or returns undefined when the name is taken in the project. It has no usable password. */
export async function createServiceAccount(projectId: string, name: string) {
  const passwordHash = await Bun.password.hash(randomBytes(32).toString('base64url'), 'argon2id')
  const [user] = await db
    .insert(users)
    .values({ username: `${name}@${projectId}`, passwordHash, projectId })
    .onConflictDoNothing()
    .returning(publicUser)
  return user
}

/** The people: every user but service accounts. */
export const listUsers = () => db.select(publicUser).from(users).where(isNull(users.projectId)).orderBy(users.username)

export const getUser = async (id: string) => (await db.select(publicUser).from(users).where(eq(users.id, id)))[0]

/** Deletes a user, with their sessions, tokens, access keys and project roles. */
export async function deleteUser(id: string) {
  // Its access keys go with it (a cascade), so collect them first for the features that undo them.
  const keys = await db.select({ id: accessKeys.id }).from(accessKeys).where(eq(accessKeys.userId, id))
  const gone = await db.delete(users).where(eq(users.id, id)).returning({ id: users.id })
  if (gone.length) await afterAccessKeysDeleted(keys.map((k) => k.id))
  return gone.length > 0
}
