/** What buckets use from IAM. The app calls `configureBuckets` once at start. */
export type BucketDeps = {
  /** The secret of access key `accessKeyId`, or undefined when there is no such key. */
  accessKeySecret(accessKeyId: string): Promise<string | undefined>
}

let current: BucketDeps | undefined

export const configureBuckets = (deps: BucketDeps) => {
  current = deps
}

export const deps = () => {
  if (!current) throw new Error('configureBuckets was not called')
  return current
}
