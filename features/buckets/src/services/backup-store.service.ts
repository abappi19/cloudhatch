import { SYSTEM_PREFIX } from '../consts/object-store.const'
import { bucketCall, emptyBucket, objects } from './object-store.service'

/** The bucket a project's backups go in, kept by the control plane and not listed with the project's buckets. */
const backupBucket = (projectId: string) => `${SYSTEM_PREFIX}backups-${projectId}`
const noBucket = (error: { code?: string }) => error.code === 'NoSuchBucket'

/** Writes `body` to `key` in a bucket the control plane keeps, making the bucket on first use. */
async function putIn(bucket: string, key: string, body: Blob | ReadableStream) {
  await bucketCall('PUT', bucket, { ok: [409] }) // ponytail: one extra request per put, to make the bucket on first use
  await objects(bucket).write(key, body instanceof ReadableStream ? new Response(body) : body)
}

/**
 * Where other features keep a project's backups (database dumps, control-plane copies), on the object
 * store. Bodies and reads are streamed, so a large dump never sits in memory whole.
 */
export const backupStore = {
  put: (projectId: string, key: string, body: Blob | ReadableStream) => putIn(backupBucket(projectId), key, body),
  /** The object's bytes as a stream. Reading it fails when there is no such object. */
  get: (projectId: string, key: string): ReadableStream<Uint8Array> => objects(backupBucket(projectId)).file(key).stream(),
  async list(projectId: string, prefix = '') {
    const client = objects(backupBucket(projectId))
    const found: { key: string; size: number; lastModified: Date }[] = []
    let continuationToken: string | undefined
    do {
      const page = await client.list({ prefix, continuationToken }).catch((error) => {
        if (noBucket(error)) return { contents: [], isTruncated: false, nextContinuationToken: undefined }
        throw error
      })
      for (const o of page.contents ?? []) found.push({ key: o.key, size: o.size ?? 0, lastModified: new Date(o.lastModified ?? 0) })
      continuationToken = page.isTruncated ? page.nextContinuationToken : undefined
    } while (continuationToken)
    return found
  },
  async delete(projectId: string, key: string) {
    await objects(backupBucket(projectId))
      .delete(key)
      .catch((error) => {
        if (!noBucket(error)) throw error
      })
  },
}

/**
 * Copies the control plane's own backup file at `path` to `cloudhatch-backups/<name>`, streamed from disk.
 * Running it again for the same name writes the same object again.
 */
export const uploadBackup = ({ name, path }: { name: string; path: string }) => putIn(`${SYSTEM_PREFIX}backups`, name, Bun.file(path))

/** Deletes a deleted project's backups and their bucket. Safe to run twice. */
export async function deleteBackups(projectId: string) {
  await emptyBucket(backupBucket(projectId))
  await bucketCall('DELETE', backupBucket(projectId), { ok: [404] })
}
