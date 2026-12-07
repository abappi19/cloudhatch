import { Elysia } from 'elysia'
import { bucketsRoutes } from './routes'
import './services/project-hooks.service'
import './resources/bucket.resource'

/** S3 buckets, under /v1/projects/:project/buckets. The S3 endpoint itself is the object store's. */
export const bucketsFeature = new Elysia({ name: 'feature-buckets' }).use(bucketsRoutes)

export { bucketJobs } from './services/bucket-jobs.service'
export { backupStore, uploadBackup } from './services/backup-store.service'
export { serviceBucket } from './services/service-bucket.service'
export { configureBuckets, type BucketDeps } from './services/deps.service'
export { deleteProjectBuckets } from './services/project-hooks.service'
export { buckets, bucketGrants, type Bucket } from './db/buckets.schema'
export { revokeAccessKeys } from './services/grants.service'
