import { status } from 'elysia'
import { db } from '@cloudhatch/db'
import { activity } from '@cloudhatch/db/schema/activity.schema'
import { getBucket } from './buckets.service'
import { objects } from './object-store.service'

const ready = async (projectId: string, id: string) => {
  const bucket = await getBucket(projectId, id)
  if (bucket.status !== 'available') throw status(409, `The bucket is ${bucket.status}`)
  return bucket
}

/** One page (up to 1000) of the objects under `prefix`, with the "folders" below it, for the console's object browser. */
export async function listObjects(projectId: string, id: string, { prefix = '', continuationToken }: { prefix?: string; continuationToken?: string }) {
  const bucket = await ready(projectId, id)
  const page = await objects(bucket.name).list({ prefix, delimiter: '/', continuationToken })
  return {
    objects: (page.contents ?? []).map((o) => ({ key: o.key, size: o.size ?? 0, lastModified: o.lastModified ?? null })),
    folders: (page.commonPrefixes ?? []).map((p) => p.prefix),
    nextContinuationToken: page.isTruncated ? (page.nextContinuationToken ?? null) : null,
  }
}

/** Deletes one object, as the console does for its user; written to the bucket's activity. */
export async function deleteObject(projectId: string, id: string, key: string, actor: string) {
  const bucket = await ready(projectId, id)
  await objects(bucket.name).delete(key)
  await db.insert(activity).values({ projectId, resourceType: 'bucket', resourceId: bucket.id, action: 'bucket.object.delete', actor, message: key })
}
