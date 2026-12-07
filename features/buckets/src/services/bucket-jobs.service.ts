import { eq } from 'drizzle-orm'
import { db } from '@cloudhatch/db'
import { releaseQuota } from '@cloudhatch/feature-projects'
import type { Handler, Handlers } from '@cloudhatch/jobs'
import { type Bucket, bucketGrants, buckets } from '../db/buckets.schema'
import { corsXml, expiryXml, identityActions, publicReadPolicy } from '../utils/bucket-config.util'
import { deps } from './deps.service'
import { deleteBackups } from './backup-store.service'
import { bucketCall, emptyBucket, setIdentity } from './object-store.service'

/** Sets the bucket's policy, CORS rules and lifecycle on the store to what the row says. Safe to run twice. */
async function applySettings(bucket: Bucket) {
  const set = (query: string, body: string | false) =>
    body ? bucketCall('PUT', bucket.name, { query, body }) : bucketCall('DELETE', bucket.name, { query, ok: [404] })
  await set('policy', bucket.public && publicReadPolicy(bucket.name))
  await set('cors', bucket.cors.length > 0 && corsXml(bucket.cors))
  await set('lifecycle', bucket.expireDays !== null && expiryXml(bucket.expireDays))
}

/** Writes access key `accessKeyId`'s identity on the store from its grants, or removes it when it has none. */
async function syncIdentity(accessKeyId: string) {
  const grants = await db
    .select({ bucket: buckets.name, access: bucketGrants.access })
    .from(bucketGrants)
    .innerJoin(buckets, eq(bucketGrants.bucketId, buckets.id))
    .where(eq(bucketGrants.accessKeyId, accessKeyId))
  const secret = grants.length ? await deps().accessKeySecret(accessKeyId) : undefined
  await setIdentity(
    accessKeyId,
    secret ? { name: accessKeyId, credentials: [{ access_key: accessKeyId, secret_key: secret }], actions: identityActions(grants) } : undefined,
  )
}

const load = (id: string) => db.select().from(buckets).where(eq(buckets.id, id)).get()
const settle = (id: string, set: Partial<Bucket>) => db.update(buckets).set(set).where(eq(buckets.id, id))

// A bucket job whose last attempt fails leaves the bucket in status `error`.
const orError =
  (handler: Handler): Handler =>
  async (job) => {
    try {
      return await handler(job)
    } catch (error) {
      if (job.attempts + 1 >= job.maxAttempts) await settle(job.resourceId, { status: 'error' })
      throw error
    }
  }

/** The bucket jobs. Each makes the store match the database, so a step can run twice. */
export const bucketJobs: Handlers = {
  'bucket.create': orError(async (job) => {
    const bucket = await load(job.resourceId)
    if (!bucket) return { done: true }
    await bucketCall('PUT', bucket.name, { ok: [409] }) // 409: made by this job's run before
    await applySettings(bucket)
    await settle(bucket.id, { status: 'available' })
    return { done: true }
  }),
  // Makes the bucket too, so an update retries a create that ended in `error`.
  'bucket.update': orError(async (job) => {
    const bucket = (await load(job.resourceId))!
    await bucketCall('PUT', bucket.name, { ok: [409] })
    await applySettings(bucket)
    await settle(bucket.id, { status: 'available' })
    return { done: true }
  }),
  // `start` deletes the bucket (emptying it first when its project is being deleted) and its row, and so its
  // grants; then `identities` updates the keys that had them.
  'bucket.delete': orError(async (job) => {
    if (job.step === 'identities') {
      for (const key of job.state.keys as string[]) await syncIdentity(key)
      return { done: true }
    }
    const bucket = await load(job.resourceId)
    if (!bucket) return { done: true }
    const keys = (await db.select({ key: bucketGrants.accessKeyId }).from(bucketGrants).where(eq(bucketGrants.bucketId, bucket.id))).map((g) => g.key)
    if (job.state.purge) await emptyBucket(bucket.name)
    await bucketCall('DELETE', bucket.name, { ok: [404] })
    await db.delete(buckets).where(eq(buckets.id, bucket.id))
    await releaseQuota(bucket.projectId, 'buckets', 1)
    return { next: 'identities', state: { keys } }
  }),
  async 'backups.delete'(job) {
    await deleteBackups(job.resourceId)
    return { done: true }
  },
  async 'bucket.grant'(job) {
    await syncIdentity(String(job.state.accessKeyId))
    return { done: true }
  },
}
