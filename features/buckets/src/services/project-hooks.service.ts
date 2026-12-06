import { and, count, eq, ne } from 'drizzle-orm'
import { db } from '@cloudhatch/db'
import { memberLeft, registerProjectHooks } from '@cloudhatch/feature-projects'
import { enqueue } from '@cloudhatch/jobs'
import { buckets } from '../db/buckets.schema'
import { queueBucketJob } from './buckets.service'
import { revokeAccessKeys } from './grants.service'

/** Deletes every bucket of a deleted project, objects and all, and its backups, each by a job. Safe to run twice. */
export async function deleteProjectBuckets(projectId: string) {
  const left = await db
    .select()
    .from(buckets)
    .where(and(eq(buckets.projectId, projectId), ne(buckets.status, 'deleting')))
  for (const bucket of left) {
    await db.update(buckets).set({ status: 'deleting' }).where(eq(buckets.id, bucket.id))
    await queueBucketJob(bucket, 'bucket.delete', 'system', { purge: true })
  }
  await enqueue({ kind: 'backups.delete', resourceType: 'project', resourceId: projectId, projectId, actor: 'system' })
}

registerProjectHooks({
  name: 'buckets',
  onProjectDelete: deleteProjectBuckets,
  countUsage: async (projectId) => {
    const [row] = await db.select({ n: count() }).from(buckets).where(eq(buckets.projectId, projectId))
    return { buckets: row?.n ?? 0 }
  },
})

// A user who leaves a project loses their access keys' grants on its buckets.
memberLeft.push((projectId, keys) => revokeAccessKeys(keys, projectId))
