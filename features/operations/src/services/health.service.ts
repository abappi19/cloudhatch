import { and, count, desc, eq, gte, sql } from 'drizzle-orm'
import { listBackups } from '@cloudhatch/backup/backup'
import { db } from '@cloudhatch/db'
import { jobs } from '@cloudhatch/db/schema/jobs.schema'
import { nodes } from '@cloudhatch/db/schema/nodes.schema'
import { BACKUP_DIR, SERVICES } from '../consts/operations.const'

const DAY = 86_400_000

const up = (url: string) =>
  fetch(`${url}/health`, { signal: AbortSignal.timeout(2000) })
    .then((res) => res.ok)
    .catch(() => false)

/**
 * The cluster at a glance, for the console's status page: the nodes, the services and whether they answer,
 * the job queue, the jobs that failed in the last day, and the last backup. `degraded` when a node is
 * offline, a service is down or a job failed in the last day.
 */
export async function clusterHealth(dir = BACKUP_DIR) {
  const since = new Date(Date.now() - DAY)
  const [nodeRows, queue, failedRecently, services] = await Promise.all([
    db
      .select({
        id: nodes.id,
        name: nodes.name,
        status: nodes.status,
        roles: nodes.roles,
        kvm: nodes.kvm,
        kvmReason: nodes.kvmReason,
        lastSeenAt: nodes.lastSeenAt,
      })
      .from(nodes)
      .orderBy(nodes.name),
    db.select({ status: jobs.status, count: count() }).from(jobs).groupBy(jobs.status),
    db
      .select({ id: jobs.id, kind: jobs.kind, resourceId: jobs.resourceId, error: jobs.error, failedAt: jobs.updatedAt })
      .from(jobs)
      .where(and(eq(jobs.status, 'failed'), gte(jobs.updatedAt, since)))
      .orderBy(desc(jobs.updatedAt))
      .limit(20),
    Promise.all(SERVICES.map(async ([name, url]) => ({ name, configured: !!url, up: url ? await up(url) : false }))),
  ])
  const database = !!(await db.get<{ ok: number }>(sql`SELECT 1 AS ok`))
  const jobsBy = Object.fromEntries(queue.map((q) => [q.status, q.count]))
  const degraded = nodeRows.some((n) => n.status === 'offline') || services.some((s) => s.configured && !s.up) || failedRecently.length > 0 || !database
  const [lastBackup] = listBackups(dir)
  return {
    status: degraded ? ('degraded' as const) : ('ok' as const),
    database,
    nodes: nodeRows,
    services,
    jobs: { queued: jobsBy.queued ?? 0, running: jobsBy.running ?? 0, failedLastDay: failedRecently.length, recentFailures: failedRecently },
    lastBackup: lastBackup ? { name: lastBackup.name, size: lastBackup.size, createdAt: lastBackup.createdAt } : null,
  }
}
