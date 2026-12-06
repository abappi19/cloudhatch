import { and, desc, eq, sql } from 'drizzle-orm'
import type { Principal } from '@cloudhatch/core/middlewares/guard'
import { db } from '@cloudhatch/db'
import { record, seal, unseal } from '@cloudhatch/feature-iam'
import { secretVersions, secrets } from '../db/secrets.schema'

const log = (principal: Principal | null, projectId: string, secretId: string, action: string, message?: string) =>
  record(principal, { projectId, resourceType: 'secret', resourceId: secretId, action, message })

const one = (projectId: string, id: string) =>
  db
    .select()
    .from(secrets)
    .where(and(eq(secrets.projectId, projectId), eq(secrets.id, id)))
    .get()

const byName = (projectId: string, name: string) =>
  db
    .select()
    .from(secrets)
    .where(and(eq(secrets.projectId, projectId), eq(secrets.name, name)))
    .get()

export const listSecrets = (projectId: string) => db.select().from(secrets).where(eq(secrets.projectId, projectId)).orderBy(secrets.name)

/** The secret and when each version was made, never a value. */
export async function getSecret(projectId: string, id: string) {
  const secret = await one(projectId, id)
  if (!secret) return undefined
  const versions = await db
    .select({ version: secretVersions.version, createdAt: secretVersions.createdAt })
    .from(secretVersions)
    .where(eq(secretVersions.secretId, id))
    .orderBy(desc(secretVersions.version))
  return { ...secret, versions }
}

/** Makes a secret with `value` as version 1, or returns 'taken' when the project has the name. */
export async function createSecret(projectId: string, input: { name: string; description?: string; value: string }, principal: Principal | null) {
  if (await byName(projectId, input.name)) return 'taken'
  const [secret] = await db.insert(secrets).values({ projectId, name: input.name, description: input.description }).returning()
  await db.insert(secretVersions).values({ secretId: secret!.id, version: 1, value: seal(input.value) })
  await log(principal, projectId, secret!.id, 'secret.create')
  return secret!
}

/** Adds `value` as the secret's next version, which reads then get by default. */
export async function addVersion(projectId: string, id: string, value: string, principal: Principal | null) {
  const [secret] = await db
    .update(secrets)
    .set({ latestVersion: sql`${secrets.latestVersion} + 1` })
    .where(and(eq(secrets.projectId, projectId), eq(secrets.id, id)))
    .returning()
  if (!secret) return undefined
  await db.insert(secretVersions).values({ secretId: id, version: secret.latestVersion, value: seal(value) })
  await log(principal, projectId, id, 'secret.version.create', `Version ${secret.latestVersion}`)
  return secret
}

/** A version's value (the newest without `version`). The read is logged; the value never is. */
export async function readValue(projectId: string, id: string, version: number | undefined, principal: Principal | null) {
  const secret = await one(projectId, id)
  if (!secret) return undefined
  const wanted = version ?? secret.latestVersion
  const row = await db
    .select()
    .from(secretVersions)
    .where(and(eq(secretVersions.secretId, id), eq(secretVersions.version, wanted)))
    .get()
  if (!row) return undefined
  await log(principal, projectId, id, 'secret.read', `Version ${wanted}`)
  return { version: wanted, value: unseal(row.value) }
}

export async function deleteSecret(projectId: string, id: string, principal: Principal | null) {
  const [gone] = await db
    .delete(secrets)
    .where(and(eq(secrets.projectId, projectId), eq(secrets.id, id)))
    .returning()
  if (gone) await log(principal, projectId, id, 'secret.delete')
  return gone
}

// For other features, by name: what the control plane keeps for a resource, such as a database's password.

/** Stores `value` under `name`: a new secret, or a new version of the one there. */
export async function putSecret(projectId: string, name: string, value: string, principal: Principal | null = null, description?: string) {
  const found = await byName(projectId, name)
  if (found) return addVersion(projectId, found.id, value, principal)
  return createSecret(projectId, { name, value, description }, principal)
}

/** The newest value under `name`, or undefined. Not logged: for the control plane's own use, such as a job. */
export async function secretValue(projectId: string, name: string) {
  const found = await byName(projectId, name)
  if (!found) return undefined
  const row = await db
    .select({ value: secretVersions.value })
    .from(secretVersions)
    .where(and(eq(secretVersions.secretId, found.id), eq(secretVersions.version, found.latestVersion)))
    .get()
  return row && unseal(row.value)
}

/** Deletes the secret named `name`, if there is one. */
export async function removeSecret(projectId: string, name: string, principal: Principal | null = null) {
  const found = await byName(projectId, name)
  if (found) await deleteSecret(projectId, found.id, principal)
}
