import { eq } from 'drizzle-orm'
import { db } from '@cloudhatch/db'
import { LOCKOUT_MS, LOGIN_FAILURES, SESSION_MS } from '../consts/auth.const'
import { tokens, users } from '../db/iam.schema'
import { hashToken, newSecret } from '../utils/secret.util'
import { checkTotp } from '../utils/totp.util'
import { unseal } from './seal.service'

// Failed sign-ins per address and username. A lockout is per address, so one address can't lock a user
// out for everyone.
// ponytail: in memory, one control-plane process; move to the database when the control plane runs on several nodes.
const failures = new Map<string, { count: number; until: number }>()

// Checked when the username doesn't exist, so a wrong username takes as long as a wrong password.
const dummy = await Bun.password.hash('not a real password', 'argon2id')

export type LoginResult =
  | { ok: true; token: string; expiresAt: Date; user: { id: string; username: string; admin: boolean } }
  | { ok: false; reason: 'locked' | 'wrong' | 'totp-needed' }

/** Checks a username, password and (when the user has TOTP) code, and starts a session. */
export async function login(input: { username: string; password: string; code?: string }, address: string): Promise<LoginResult> {
  const key = `${address}|${input.username}`
  const now = Date.now()
  const failed = failures.get(key)
  if (failed && failed.count >= LOGIN_FAILURES && failed.until > now) return { ok: false, reason: 'locked' }
  const fail = () => {
    const count = failed && failed.until > now ? failed.count + 1 : 1
    failures.set(key, { count, until: now + LOCKOUT_MS })
    return { ok: false, reason: 'wrong' } as const
  }

  const [user] = await db.select().from(users).where(eq(users.username, input.username))
  const passwordOk = await Bun.password.verify(input.password, user?.passwordHash ?? dummy)
  if (!user || !passwordOk || user.projectId) return fail()
  if (user.totpEnabled) {
    if (!input.code) return { ok: false, reason: 'totp-needed' }
    const step = checkTotp(unseal(user.totpSecret!), input.code, now, user.totpLastStep ?? -1)
    if (step === undefined) return fail()
    await db.update(users).set({ totpLastStep: step }).where(eq(users.id, user.id))
  }

  failures.delete(key)
  return { ok: true, ...(await startSession(user.id)), user: { id: user.id, username: user.username, admin: user.admin } }
}

/** A new session for a user whose identity was just checked: the token for the cookie, and when it ends. */
export async function startSession(userId: string) {
  const token = newSecret()
  const expiresAt = new Date(Date.now() + SESSION_MS)
  await db.insert(tokens).values({ userId, kind: 'session', hash: hashToken(token), expiresAt })
  return { token, expiresAt }
}

/** Ends a session. */
export const logout = (tokenId: string) => db.delete(tokens).where(eq(tokens.id, tokenId))
