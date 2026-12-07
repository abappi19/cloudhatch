import { status } from 'elysia'
import { objectStore } from '../consts/object-store.const'
import { getBucket } from './buckets.service'
import { objects } from './object-store.service'

/**
 * How many objects the bucket holds and their total size.
 * ponytail: lists every object, a request per 1000; read the store's own collection stats once buckets get big.
 */
export async function bucketUsage(projectId: string, id: string) {
  const bucket = await getBucket(projectId, id)
  const client = objects(bucket.name)
  let count = 0
  let bytes = 0
  let continuationToken: string | undefined
  do {
    const page = await client.list({ continuationToken })
    for (const object of page.contents ?? []) {
      count++
      bytes += object.size ?? 0
    }
    continuationToken = page.isTruncated ? page.nextContinuationToken : undefined
  } while (continuationToken)
  return { objects: count, bytes }
}

/** A URL that lets whoever holds it read (GET) or write (PUT) one object until it expires. */
export async function presign(projectId: string, id: string, { key, method, expiresIn }: { key: string; method: 'GET' | 'PUT'; expiresIn: number }) {
  const bucket = await getBucket(projectId, id)
  if (bucket.status !== 'available') throw status(409, `The bucket is ${bucket.status}`)
  const url = objects(bucket.name, objectStore().publicUrl).presign(key, { method, expiresIn })
  return { url, expiresAt: new Date(Date.now() + expiresIn * 1000) }
}
