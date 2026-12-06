import { and, eq, getTableColumns } from 'drizzle-orm'
import { db } from '@cloudhatch/db'
import { activity } from '@cloudhatch/db/schema/activity.schema'
import { keyPairs } from '../db/keypairs.schema'
import { generateKeyPair, parsePublicKey } from '../utils/ssh-key.util'

const { projectId: _, ...shown } = getTableColumns(keyPairs)

export const listKeyPairs = (projectId: string) => db.select(shown).from(keyPairs).where(eq(keyPairs.projectId, projectId)).orderBy(keyPairs.name)

export const findKeyPair = (projectId: string, id: string) =>
  db
    .select(shown)
    .from(keyPairs)
    .where(and(eq(keyPairs.projectId, projectId), eq(keyPairs.id, id)))
    .get()

const log = (projectId: string, resourceId: string, action: string, actor: string) =>
  db.insert(activity).values({ projectId, resourceType: 'key-pair', resourceId, action, actor })

/**
 * Imports `publicKey`, or without one generates a pair and returns its private key, the only time it is
 * seen. Returns 'invalid' for a key that isn't one, 'taken' when the project has the name.
 */
export async function createKeyPair(projectId: string, name: string, publicKey: string | undefined, actor: string) {
  const key = publicKey === undefined ? generateKeyPair(name) : parsePublicKey(publicKey)
  if (!key) return 'invalid'
  if (
    await db
      .select({ id: keyPairs.id })
      .from(keyPairs)
      .where(and(eq(keyPairs.projectId, projectId), eq(keyPairs.name, name)))
      .get()
  )
    return 'taken'
  const [saved] = await db.insert(keyPairs).values({ projectId, name, type: key.type, publicKey: key.publicKey, fingerprint: key.fingerprint }).returning(shown)
  await log(projectId, saved!.id, publicKey === undefined ? 'key-pair.create' : 'key-pair.import', actor)
  return 'privateKey' in key ? { ...saved!, privateKey: key.privateKey } : saved!
}

/** Deletes the key pair. Instances launched with it keep the key they were given. */
export async function deleteKeyPair(projectId: string, id: string, actor: string) {
  const [gone] = await db
    .delete(keyPairs)
    .where(and(eq(keyPairs.projectId, projectId), eq(keyPairs.id, id)))
    .returning()
  if (gone) await log(projectId, id, 'key-pair.delete', actor)
  return gone
}
