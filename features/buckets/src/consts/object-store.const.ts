// Where the node's object store answers (vendor/seaweedfs/<version>/run.sh) and the control plane's own key
// on it, read when first used. CLOUDHATCH_S3_PUBLIC_URL is the address presigned URLs carry, for when
// clients reach the store by another name than the control plane does.
export const objectStore = () => {
  const url = process.env.CLOUDHATCH_S3_URL ?? 'http://127.0.0.1:8333'
  return {
    url,
    publicUrl: process.env.CLOUDHATCH_S3_PUBLIC_URL ?? url,
    filerUrl: process.env.CLOUDHATCH_S3_FILER_URL ?? 'http://127.0.0.1:8888',
    accessKeyId: process.env.CLOUDHATCH_S3_ADMIN_KEY ?? '',
    secretAccessKey: process.env.CLOUDHATCH_S3_ADMIN_SECRET ?? '',
  }
}

/** The prefix of the buckets the control plane keeps for itself; user buckets can't take it. */
export const SYSTEM_PREFIX = 'cloudhatch-'
