import { eq } from 'drizzle-orm'
import { db } from '@cloudhatch/db'
import { users } from '../db/iam.schema'

/** What the API shows of a user: never the password hash or TOTP secret. */
export const publicUser = { id: users.id, username: users.username, admin: users.admin, totpEnabled: users.totpEnabled, createdAt: users.createdAt }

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

export const listUsers = () => db.select(publicUser).from(users).orderBy(users.username)

export const getUser = async (id: string) => (await db.select(publicUser).from(users).where(eq(users.id, id)))[0]

/** Deletes a user, with their sessions, tokens, access keys and project roles. */
export const deleteUser = async (id: string) => (await db.delete(users).where(eq(users.id, id)).returning({ id: users.id })).length > 0
