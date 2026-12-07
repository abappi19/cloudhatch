import { randomBytes } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { db } from '@cloudhatch/db'
import { users } from '../db/iam.schema'
import { base32, checkTotp } from '../utils/totp.util'
import { seal, unseal } from './seal.service'

const load = async (userId: string) => (await db.select().from(users).where(eq(users.id, userId)))[0]!

/** Starts TOTP enrolment: a new secret for the user's app, which takes effect once `confirmTotp` sees a code. */
export async function startTotp(userId: string) {
  const user = await load(userId)
  if (user.totpEnabled) return undefined
  const secret = base32(randomBytes(20))
  await db
    .update(users)
    .set({ totpSecret: seal(secret), totpLastStep: null })
    .where(eq(users.id, userId))
  const uri = `otpauth://totp/cloudhatch:${encodeURIComponent(user.username)}?secret=${secret}&issuer=cloudhatch`
  return { secret, uri }
}

// The code must be right for the user's secret, and not one already used.
const check = async (userId: string, code: string) => {
  const user = await load(userId)
  if (!user.totpSecret) return undefined
  const step = checkTotp(unseal(user.totpSecret), code, Date.now(), user.totpLastStep ?? -1)
  if (step !== undefined) await db.update(users).set({ totpLastStep: step }).where(eq(users.id, userId))
  return step === undefined ? undefined : user
}

/** Turns TOTP on, when `code` is right for the secret `startTotp` gave. */
export async function confirmTotp(userId: string, code: string) {
  const user = await check(userId, code)
  if (!user || user.totpEnabled) return false
  await db.update(users).set({ totpEnabled: true }).where(eq(users.id, userId))
  return true
}

/** Turns TOTP off, when `code` is right. */
export async function disableTotp(userId: string, code: string) {
  const user = await check(userId, code)
  if (!user?.totpEnabled) return false
  await db.update(users).set({ totpEnabled: false, totpSecret: null, totpLastStep: null }).where(eq(users.id, userId))
  return true
}
