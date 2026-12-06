import { timingSafeEqual } from 'node:crypto'
import { eq } from 'drizzle-orm'
import type { Principal } from '@cloudhatch/core/middlewares/guard'
import { db } from '@cloudhatch/db'
import { accessKeys, users } from '../../db/iam.schema'
import { unseal } from '../seal.service'

const sha256 = (text: string) => new Bun.CryptoHasher('sha256').update(text).digest()

/**
 * The user an access key ID and its secret sign in as, for services that take them as a user name and
 * password (`docker login` against a registry). Compares hashes, so it is constant-time whatever the length.
 */
export async function principalFromAccessKey(keyId: string, secret: string): Promise<Principal | undefined> {
  const [key] = await db
    .select({ secret: accessKeys.secret, userId: users.id, admin: users.admin })
    .from(accessKeys)
    .innerJoin(users, eq(users.id, accessKeys.userId))
    .where(eq(accessKeys.id, keyId))
  if (!key || !timingSafeEqual(sha256(unseal(key.secret)), sha256(secret))) return undefined
  return { kind: 'user', id: key.userId, admin: key.admin, via: 'key', credentialId: keyId }
}
