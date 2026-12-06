import { and, eq } from 'drizzle-orm'
import { status } from 'elysia'
import { db } from '@cloudhatch/db'
import { checkQuota } from '@cloudhatch/feature-projects'
import { enqueue } from '@cloudhatch/jobs'
import { SYSTEM_PREFIX } from '../consts/object-store.const'
import { type Bucket, type CorsRule, buckets } from '../db/buckets.schema'
import { objects } from './object-store.service'

type Settings = { public?: boolean; cors?: CorsRule[]; expireDays?: number | null }

export const listBuckets = (projectId: string) => db.select().from(buckets).where(eq(buckets.projectId, projectId)).orderBy(buckets.name)

export async function getBucket(projectId: string, id: string) {
  const bucket = await db
    .select()
    .from(buckets)
    .where(and(eq(buckets.projectId, projectId), eq(buckets.id, id)))
    .get()
  if (!bucket) throw status(404, 'Bucket not found')
  return bucket
}

/**
 * Queues a bucket job. It retries 10 times with backoff (about 17 minutes in all), so the object store being
 * down for a while delays it; past that the bucket shows `error`, and saving its settings again retries.
 */
export const queueBucketJob = (bucket: Bucket, kind: string, actor: string, state?: Record<string, unknown>) =>
  enqueue({ kind, resourceType: 'bucket', resourceId: bucket.id, projectId: bucket.projectId, actor, state, maxAttempts: 10 })

export async function createBucket(projectId: string, { name, ...settings }: { name: string } & Settings, actor: string) {
  if (name.startsWith(SYSTEM_PREFIX)) throw status(400, `Bucket names starting with ${SYSTEM_PREFIX} are kept for cloudhatch`)
  if (await db.select({ id: buckets.id }).from(buckets).where(eq(buckets.name, name)).get()) throw status(409, `The bucket name ${name} is taken`)
  if (!(await checkQuota(projectId, 'buckets', 1))) throw status(403, "Another bucket would pass the project's bucket quota")
  const [bucket] = await db
    .insert(buckets)
    .values({ projectId, name, ...settings })
    .returning()
  await queueBucketJob(bucket!, 'bucket.create', actor)
  return bucket!
}

/** Makes the bucket public or private, or changes its CORS rules or object expiry. */
export async function updateBucket(projectId: string, id: string, settings: Settings, actor: string) {
  const bucket = await getBucket(projectId, id)
  if (bucket.status !== 'available' && bucket.status !== 'error') throw status(409, `The bucket is ${bucket.status}`)
  const [saved] = await db
    .update(buckets)
    .set({ ...settings, status: 'updating' })
    .where(eq(buckets.id, id))
    .returning()
  await queueBucketJob(bucket, 'bucket.update', actor)
  return saved!
}

/** Deletes an empty bucket, and the access its keys had to it. */
export async function deleteBucket(projectId: string, id: string, actor: string) {
  const bucket = await getBucket(projectId, id)
  if (bucket.status !== 'available' && bucket.status !== 'error') throw status(409, `The bucket is ${bucket.status}`)
  const page = await objects(bucket.name)
    .list({ maxKeys: 1 })
    .catch((error: { code?: string }) => {
      if (error.code === 'NoSuchBucket') return { contents: [] }
      throw error
    })
  if (page.contents?.length) throw status(409, 'Empty the bucket before deleting it')
  const [saved] = await db.update(buckets).set({ status: 'deleting' }).where(eq(buckets.id, id)).returning()
  await queueBucketJob(bucket, 'bucket.delete', actor)
  return saved!
}
