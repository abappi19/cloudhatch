import { randomBytes } from 'node:crypto'
import { and, eq } from 'drizzle-orm'
import { db } from '@cloudhatch/db'
import { accessKeys, tokens } from '../db/iam.schema'
import { hashToken, newSecret } from '../utils/secret.util'
import { seal, unseal } from './seal.service'

// A user's own long-lived credentials: API tokens for `Authorization: Bearer`, and access keys for SigV4.
// Each secret is returned once, when it is made, and never again.

export async function createToken(userId: string, name: string, expiresAt?: Date) {
  const token = `cht_${newSecret()}`
  const [row] = await db
    .insert(tokens)
    .values({ userId, kind: 'api', name, hash: hashToken(token), expiresAt })
    .returning({ id: tokens.id, name: tokens.name, expiresAt: tokens.expiresAt, createdAt: tokens.createdAt })
  return { ...row!, token }
}

export const listTokens = (userId: string) =>
  db
    .select({ id: tokens.id, name: tokens.name, expiresAt: tokens.expiresAt, createdAt: tokens.createdAt })
    .from(tokens)
    .where(and(eq(tokens.userId, userId), eq(tokens.kind, 'api')))

export const deleteToken = async (userId: string, id: string) =>
  (
    await db
      .delete(tokens)
      .where(and(eq(tokens.id, id), eq(tokens.userId, userId), eq(tokens.kind, 'api')))
      .returning({ id: tokens.id })
  ).length > 0

// AWS's key IDs are 20 upper-case characters (AKIA…) and secrets 40; signers expect that shape.
const keyChars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
const newKeyId = () => `CHAK${[...randomBytes(16)].map((b) => keyChars[b % 32]).join('')}`

export async function createAccessKey(userId: string, name?: string) {
  const secret = randomBytes(30).toString('base64')
  const [row] = await db
    .insert(accessKeys)
    .values({ id: newKeyId(), userId, name, secret: seal(secret) })
    .returning({ id: accessKeys.id, name: accessKeys.name, createdAt: accessKeys.createdAt })
  return { ...row!, secret }
}

export const listAccessKeys = (userId: string) =>
  db.select({ id: accessKeys.id, name: accessKeys.name, createdAt: accessKeys.createdAt }).from(accessKeys).where(eq(accessKeys.userId, userId))

/** What other features undo once access keys are deleted, such as their bucket access on the object store. The app pushes one in. */
export const accessKeysDeleted: ((ids: string[]) => Promise<void>)[] = []

export const afterAccessKeysDeleted = async (ids: string[]) => {
  if (ids.length) for (const hook of accessKeysDeleted) await hook(ids)
}

export async function deleteAccessKey(userId: string, id: string) {
  const gone = await db
    .delete(accessKeys)
    .where(and(eq(accessKeys.id, id), eq(accessKeys.userId, userId)))
    .returning({ id: accessKeys.id })
  await afterAccessKeysDeleted(gone.map((k) => k.id))
  return gone.length > 0
}

/** An access key's secret, unsealed, for services that must check SigV4 themselves (the object store). Never return it from a route. */
export const accessKeySecret = async (id: string) => {
  const [key] = await db.select({ secret: accessKeys.secret }).from(accessKeys).where(eq(accessKeys.id, id))
  return key ? unseal(key.secret) : undefined
}
