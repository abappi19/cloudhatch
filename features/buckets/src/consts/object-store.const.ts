import { env } from '@cloudhatch/core/consts/env'

/** Where the node's object store answers and the control plane's own key on it (core's env). */
export const objectStore = () => ({
  url: env.CLOUDHATCH_S3_URL,
  publicUrl: env.CLOUDHATCH_S3_PUBLIC_URL,
  filerUrl: env.CLOUDHATCH_S3_FILER_URL,
  accessKeyId: env.CLOUDHATCH_S3_ADMIN_KEY,
  secretAccessKey: env.CLOUDHATCH_S3_ADMIN_SECRET,
  filerJwtKey: env.CLOUDHATCH_S3_FILER_JWT_KEY,
})

/** The prefix of the buckets the control plane keeps for itself; user buckets can't take it. */
export const SYSTEM_PREFIX = 'cloudhatch-'
