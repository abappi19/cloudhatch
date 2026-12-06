import { basename } from 'node:path'
import { and, eq, inArray } from 'drizzle-orm'
import { backup } from '@cloudhatch/backup/backup'
import { db } from '@cloudhatch/db'
import { jobs } from '@cloudhatch/db/schema/jobs.schema'
import { recordActivity } from '@cloudhatch/feature-activity'
import { enqueue, type Handlers } from '@cloudhatch/jobs'
import { DB_PATH } from '@cloudhatch/db/path'
import { BACKUP_DIR, BACKUP_EVERY_MS, BACKUP_RESOURCE, BACKUPS_KEPT } from '../consts/operations.const'
import type { UploadBackup } from '../types/upload.type'

const log = (action: string, message: string) =>
  recordActivity({ projectId: null, resourceType: 'cluster', resourceId: BACKUP_RESOURCE, action, actor: 'system', message })

/**
 * Makes sure the backup job exists. With `now`, it runs at once; otherwise a new one runs at once and an
 * existing one keeps its time, so restarting the control plane doesn't back up (and prune) each time.
 */
export async function scheduleBackups({ now = false, actor = 'system' } = {}) {
  const [job] = await db
    .select()
    .from(jobs)
    .where(and(eq(jobs.resourceId, BACKUP_RESOURCE), inArray(jobs.status, ['queued', 'running'])))
  if (!job) await enqueue({ kind: 'operations.backup', resourceType: 'cluster', resourceId: BACKUP_RESOURCE, actor })
  else if (now && job.status === 'queued') await db.update(jobs).set({ runAt: new Date() }).where(eq(jobs.id, job.id))
}

/**
 * The `operations.backup` job: backs up the database, keeps the newest few, uploads the new one when
 * `upload` is given, and runs again a day later. A failed backup is written to the activity log and tried
 * again the next day.
 */
export const operationsHandlers = ({
  upload,
  dbPath = DB_PATH,
  dir = BACKUP_DIR,
}: { upload?: UploadBackup; dbPath?: string; dir?: string } = {}): Handlers => ({
  'operations.backup': async () => {
    try {
      if (dbPath === ':memory:') throw new Error('The database is in memory, with no file to back up')
      const path = backup(dbPath, dir, { keep: BACKUPS_KEPT })
      // The local copy counts as done even when the upload fails; the message says which.
      const uploaded =
        upload &&
        (await upload({ name: basename(path), path }).then(
          () => ', uploaded',
          (error: Error) => `, not uploaded: ${error.message}`,
        ))
      await log('cluster.backup.done', `${basename(path)}${uploaded ?? ''}`)
    } catch (error) {
      await log('cluster.backup.failed', (error as Error).message)
    }
    return { next: 'start', delayMs: BACKUP_EVERY_MS }
  },
})
