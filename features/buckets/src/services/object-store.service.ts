import { AwsClient } from 'aws4fetch'
import { objectStore } from '../consts/object-store.const'
import { filerJwt } from '../utils/jwt.util'

/** An error the object store answered with: its HTTP status and S3 error code. */
export class ObjectStoreError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(`The object store answered ${status} ${code}`)
    this.name = 'ObjectStoreError'
  }
}

/**
 * A bucket-level S3 call as the control plane (`?cors`, `?lifecycle`, `?policy`, or none for the bucket
 * itself). Bun's S3 client covers objects only, so these are signed here. Answers the response, or throws
 * ObjectStoreError, except for the statuses in `ok`.
 */
export async function bucketCall(method: string, bucket: string, { query = '', body, ok = [] }: { query?: string; body?: string; ok?: number[] } = {}) {
  const store = objectStore()
  const signer = new AwsClient({ accessKeyId: store.accessKeyId, secretAccessKey: store.secretAccessKey, service: 's3', region: 'us-east-1', retries: 0 })
  const res = await signer.fetch(`${store.url}/${bucket}${query ? `?${query}` : ''}`, { method, body })
  if (res.ok || ok.includes(res.status)) return res
  const code = (await res.text()).match(/<Code>([^<]+)<\/Code>/)?.[1] ?? 'Unknown'
  throw new ObjectStoreError(res.status, code)
}

/** Bun's S3 client for the objects of `bucket`, as the control plane. */
export const objects = (bucket: string, endpoint = objectStore().url) => {
  const store = objectStore()
  return new Bun.S3Client({ endpoint, bucket, region: 'us-east-1', accessKeyId: store.accessKeyId, secretAccessKey: store.secretAccessKey })
}

/**
 * Deletes every object in `bucket`, a page at a time; nothing to do when the bucket is gone.
 * ponytail: one DELETE per object; S3's batch delete (POST ?delete) when emptying big buckets gets slow.
 */
export async function emptyBucket(bucket: string) {
  const client = objects(bucket)
  for (;;) {
    const page = await client.list({ maxKeys: 1000 }).catch((error: { code?: string }) => {
      if (error.code === 'NoSuchBucket') return { contents: [] }
      throw error
    })
    if (!page.contents?.length) return
    for (const object of page.contents) await client.delete(object.key)
  }
}

export type Identity = { name: string; credentials: { access_key: string; secret_key: string }[]; actions: string[] }

/**
 * Writes an identity of the object store, or deletes it when `identity` is undefined: one file per
 * identity under the filer's /etc/iam/identities/, which the S3 gateway reloads by itself. The filer asks for
 * a JWT signed with the key the node's run script gave it.
 */
export async function setIdentity(name: string, identity?: Identity) {
  const store = objectStore()
  const url = `${store.filerUrl}/etc/iam/identities/${encodeURIComponent(name)}.json`
  const headers = { authorization: `Bearer ${filerJwt(store.filerJwtKey)}` }
  let res: Response
  if (identity) {
    const form = new FormData()
    form.append('file', new Blob([JSON.stringify(identity)], { type: 'application/json' }), `${name}.json`)
    res = await fetch(url, { method: 'POST', body: form, headers })
  } else res = await fetch(url, { method: 'DELETE', headers })
  if (!res.ok && !(identity === undefined && res.status === 404)) throw new ObjectStoreError(res.status, 'FilerError')
}
