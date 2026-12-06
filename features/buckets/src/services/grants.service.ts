import { and, eq, inArray } from 'drizzle-orm'
import { status } from 'elysia'
import { db } from '@cloudhatch/db'
import { type bucketAccess, bucketGrants, buckets } from '../db/buckets.schema'
import { getBucket, queueBucketJob } from './buckets.service'
import { deps } from './deps.service'

export const listGrants = async (projectId: string, bucketId: string) => {
  await getBucket(projectId, bucketId)
  return db.select().from(bucketGrants).where(eq(bucketGrants.bucketId, bucketId)).orderBy(bucketGrants.accessKeyId)
}

/** Gives access key `accessKeyId` read or read-write access to the bucket, through the S3 endpoint. */
export async function setGrant(projectId: string, bucketId: string, accessKeyId: string, access: (typeof bucketAccess)[number], actor: string) {
  const bucket = await getBucket(projectId, bucketId)
  if (!(await deps().accessKeySecret(accessKeyId))) throw status(404, 'Access key not found')
  const [grant] = await db
    .insert(bucketGrants)
    .values({ bucketId, accessKeyId, access })
    .onConflictDoUpdate({ target: [bucketGrants.bucketId, bucketGrants.accessKeyId], set: { access } })
    .returning()
  await queueBucketJob(bucket, 'bucket.grant', actor, { accessKeyId })
  return grant!
}

export async function removeGrant(projectId: string, bucketId: string, accessKeyId: string, actor: string) {
  const bucket = await getBucket(projectId, bucketId)
  const [gone] = await db
    .delete(bucketGrants)
    .where(and(eq(bucketGrants.bucketId, bucketId), eq(bucketGrants.accessKeyId, accessKeyId)))
    .returning()
  if (!gone) throw status(404, 'The access key has no access to this bucket')
  await queueBucketJob(bucket, 'bucket.grant', actor, { accessKeyId })
}

/**
 * Takes access keys' grants away, and so their access on the object store: every grant of a deleted key, or
 * only those on project `projectId`'s buckets when the key's user leaves that project.
 */
export async function revokeAccessKeys(ids: string[], projectId?: string) {
  const inProject = projectId && db.select({ id: buckets.id }).from(buckets).where(eq(buckets.projectId, projectId))
  for (const accessKeyId of ids) {
    const [grant] = await db
      .delete(bucketGrants)
      .where(and(eq(bucketGrants.accessKeyId, accessKeyId), inProject ? inArray(bucketGrants.bucketId, inProject) : undefined))
      .returning()
    const bucket = grant && (await db.select().from(buckets).where(eq(buckets.id, grant.bucketId)).get())
    if (bucket) await queueBucketJob(bucket, 'bucket.grant', 'system', { accessKeyId })
  }
}
