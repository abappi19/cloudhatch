import { count, eq } from 'drizzle-orm'
import { Elysia } from 'elysia'
import { db } from '@cloudhatch/db'
import { registerProjectHooks } from '@cloudhatch/feature-projects'
import { buckets } from './db/buckets.schema'
import { bucketsRoutes } from './routes'

/** S3 buckets, under /v1/projects/:project/buckets. The S3 endpoint itself is the object store's. */
registerProjectHooks({
  name: 'buckets',
  countUsage: async (projectId) => ({ buckets: (await db.select({ n: count() }).from(buckets).where(eq(buckets.projectId, projectId)))[0]!.n }),
})

export const bucketsFeature = new Elysia({ name: 'feature-buckets' }).use(bucketsRoutes)

export { bucketJobs } from './services/bucket-jobs.service'
export { backupStore, uploadBackup } from './services/backup-store.service'
export { configureBuckets, type BucketDeps } from './services/deps.service'
export { buckets, bucketGrants, type Bucket } from './db/buckets.schema'
