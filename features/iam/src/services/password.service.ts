import { and, eq, isNull, ne } from 'drizzle-orm'
import { db } from '@cloudhatch/db'
import { tokens, users } from '../db/iam.schema'

/** Sets a user's password (never a service account's) and ends their sessions, except `keepSession` (the one making the change). */
export async function setPassword(userId: string, password: string, keepSession?: string) {
  const passwordHash = await Bun.password.hash(password, 'argon2id')
  const [user] = await db
    .update(users)
    .set({ passwordHash })
    .where(and(eq(users.id, userId), isNull(users.projectId)))
    .returning({ id: users.id })
  if (!user) return false
  await db.delete(tokens).where(and(eq(tokens.userId, userId), eq(tokens.kind, 'session'), keepSession ? ne(tokens.id, keepSession) : undefined))
  return true
}

/** Changes the caller's own password, when `current` is right. */
export async function changePassword(userId: string, current: string, next: string, keepSession?: string) {
  const [user] = await db.select({ passwordHash: users.passwordHash }).from(users).where(eq(users.id, userId))
  if (!user || !(await Bun.password.verify(current, user.passwordHash))) return false
  return setPassword(userId, next, keepSession)
}
