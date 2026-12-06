import { createHmac } from 'node:crypto'
import { objectStore, SYSTEM_PREFIX } from '../consts/object-store.const'
import { identityActions } from '../utils/bucket-config.util'
import { bucketCall, emptyBucket, setIdentity } from './object-store.service'

const bucketOf = (projectId: string, name: string) => {
  if (!/^[a-z0-9][a-z0-9-]{0,25}$/.test(name)) throw new Error(`Service bucket name ${name} must be 1 to 26 lowercase letters, digits and dashes`)
  return `${SYSTEM_PREFIX}svc-${projectId}-${name}`
}

// The key is derived from the control plane's own secret and the bucket, so granting again gives the same
// key without storing it anywhere.
const derive = (bucket: string) => {
  const mac = (what: string) => createHmac('sha256', objectStore().secretAccessKey).update(`${what}:${bucket}`).digest()
  return { accessKeyId: `CHSV${mac('key').toString('hex').slice(0, 16).toUpperCase()}`, secretAccessKey: mac('secret').toString('base64url').slice(0, 40) }
}

/**
 * Buckets the control plane keeps for a service of a project (a registry's storage, a database's WAL
 * archive), each with an S3 key that reaches that bucket only. Both calls are safe to run twice.
 */
export const serviceBucket = {
  async grant(projectId: string, name: string) {
    const bucket = bucketOf(projectId, name)
    const key = derive(bucket)
    await bucketCall('PUT', bucket, { ok: [409] })
    await setIdentity(key.accessKeyId, {
      name: key.accessKeyId,
      credentials: [{ access_key: key.accessKeyId, secret_key: key.secretAccessKey }],
      actions: identityActions([{ bucket, access: 'read-write' }]),
    })
    return { endpoint: objectStore().url, region: 'us-east-1', bucket, ...key }
  },
  /** Takes the key away and deletes the bucket with everything in it. */
  async revoke(projectId: string, name: string) {
    const bucket = bucketOf(projectId, name)
    await setIdentity(derive(bucket).accessKeyId)
    await emptyBucket(bucket)
    await bucketCall('DELETE', bucket, { ok: [404] })
  },
}
