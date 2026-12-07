import { db } from '@cloudhatch/db'
import { jobs } from '@cloudhatch/db/schema/jobs.schema'

export type NewJob = Pick<typeof jobs.$inferInsert, 'kind' | 'resourceType' | 'resourceId' | 'projectId' | 'actor' | 'state' | 'runAt' | 'maxAttempts'>

/** Queues a job. It starts at step `start` with `state` as its input. */
export const enqueue = async (job: NewJob) => (await db.insert(jobs).values(job).returning())[0]!
