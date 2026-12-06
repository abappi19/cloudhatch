import { and, eq, gte, inArray, lt, lte, ne, notExists, or, sql } from 'drizzle-orm'
import { alias } from 'drizzle-orm/sqlite-core'
import { db } from '@cloudhatch/db'
import { jobs } from '@cloudhatch/db/schema/jobs.schema'

/** How long a worker holds a job between saves. A step that takes longer returns `delayMs` and polls. */
export const LEASE_MS = 60_000

const running = alias(jobs, 'running')

/**
 * Takes the oldest job that is due, for `worker`, or returns undefined. Due means queued with `runAt` passed,
 * or running with its lease expired (its worker died: the job goes on from the step it saved). A job is
 * skipped while another job on the same resource runs. One UPDATE … RETURNING, so two workers never take
 * the same job: SQLite runs one write at a time.
 *
 * ponytail: a reclaimed job doesn't count the lost run as an attempt, so a step that kills its worker every
 * time is retried forever; count it here once a crash loop shows up.
 */
export async function claim(worker: string) {
  const now = new Date()
  const due = db
    .select({ id: jobs.id })
    .from(jobs)
    .where(
      and(
        or(and(eq(jobs.status, 'queued'), lte(jobs.runAt, now)), and(eq(jobs.status, 'running'), lt(jobs.leaseUntil, now))),
        notExists(
          db
            .select({ one: sql`1` })
            .from(running)
            .where(and(eq(running.resourceId, jobs.resourceId), eq(running.status, 'running'), gte(running.leaseUntil, now), ne(running.id, jobs.id))),
        ),
      ),
    )
    .orderBy(jobs.runAt)
    .limit(1)
  const [job] = await db
    .update(jobs)
    .set({ status: 'running', worker, leaseUntil: new Date(now.getTime() + LEASE_MS), updatedAt: now })
    .where(inArray(jobs.id, due))
    .returning()
  return job
}
