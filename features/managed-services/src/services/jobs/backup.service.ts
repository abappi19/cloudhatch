import { and, desc, eq, inArray } from 'drizzle-orm'
import { db } from '@cloudhatch/db'
import { jobs } from '@cloudhatch/db/schema/jobs.schema'
import type { Handler } from '@cloudhatch/jobs'
import type { Engine } from '@cloudhatch/managed'
import { managedBackups, type backupTriggers } from '../../db/managed-services.schema'
import { deps } from '../deps.service'
import { credentialsOf, queueJob, type Service } from '../services.service'
import { context } from './context.service'
import { run } from './exec.service'

const DAY_MS = 24 * 60 * 60_000

/**
 * Runs the engine's dump in the instance and stores what it wrote in the project's backup storage. The key
 * is the job's, so a step run twice writes the same object and one row.
 */
export async function takeBackup(service: Service, engine: Engine, trigger: (typeof backupTriggers)[number], jobId: string) {
  const { exitCode, output } = await run(deps().incus(service.nodeId!), service.id, engine.backup!.dump(await credentialsOf(service)))
  if (exitCode !== 0) throw new Error(`The ${engine.title} dump exited with ${exitCode}`)
  const key = `managed-services/${service.id}/${jobId}`
  // Streamed from Incus's recording into the store, counted on the way.
  let sizeBytes = 0
  const counted = output.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        sizeBytes += chunk.byteLength
        controller.enqueue(chunk)
      },
    }),
  )
  await deps().storage.put(service.projectId, key, counted)
  await db.insert(managedBackups).values({ serviceId: service.id, key, sizeBytes, trigger }).onConflictDoNothing()
}

/** Queues the next daily backup, unless one is queued already. */
export async function scheduleBackup(service: Service) {
  const queued = await db
    .select({ id: jobs.id })
    .from(jobs)
    .where(and(eq(jobs.resourceId, service.id), eq(jobs.kind, 'managed.backup'), eq(jobs.status, 'queued')))
    .get()
  if (!queued) await queueJob(service, 'backup', 'system', { trigger: 'scheduled' }, new Date(Date.now() + DAY_MS))
}

/**
 * Deletes the daily backups the service no longer keeps: all but the newest `keepBackups`, unless younger
 * than `keepDays`. Manual and final backups stay until deleted with the service's data.
 */
export async function pruneBackups(service: Service) {
  const daily = await db
    .select({ id: managedBackups.id, key: managedBackups.key, createdAt: managedBackups.createdAt })
    .from(managedBackups)
    .where(and(eq(managedBackups.serviceId, service.id), eq(managedBackups.trigger, 'scheduled')))
    .orderBy(desc(managedBackups.createdAt), desc(managedBackups.id))
  const since = service.keepDays === null ? Infinity : Date.now() - service.keepDays * DAY_MS
  const gone = daily.slice(service.keepBackups).filter((b) => b.createdAt.getTime() < since)
  for (const backup of gone) await deps().storage.delete(service.projectId, backup.key)
  if (gone.length)
    await db.delete(managedBackups).where(
      inArray(
        managedBackups.id,
        gone.map((b) => b.id),
      ),
    )
}

/** managed.backup: a backup now (`manual`), or the daily one (`scheduled`), which drops those past retention and queues the next. */
export const backupJob: Handler = async (job) => {
  const { service, engine } = await context(job.resourceId)
  const trigger = job.state.trigger as 'scheduled' | 'manual'
  // A scheduled backup of a service that is gone or busy skips this day; a stopped one has nothing new.
  if (service.status !== 'available' || !engine.backup) return { done: true }
  await takeBackup(service, engine, trigger, job.id)
  if (trigger === 'scheduled') {
    await pruneBackups(service)
    await scheduleBackup(service)
  }
  return { done: true }
}
