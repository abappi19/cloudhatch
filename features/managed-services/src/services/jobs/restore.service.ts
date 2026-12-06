import { eq } from 'drizzle-orm'
import { db } from '@cloudhatch/db'
import type { Handler } from '@cloudhatch/jobs'
import { managedBackups } from '../../db/managed-services.schema'
import { deps } from '../deps.service'
import { credentialsOf, updateService } from '../services.service'
import { context } from './context.service'
import { run } from './exec.service'

/** managed.restore: feeds the backup `state.backupId` to the engine's restore command, in place. */
export const restoreJob: Handler = async (job) => {
  const { service, engine, incus } = await context(job.resourceId)
  const backup = await db
    .select()
    .from(managedBackups)
    .where(eq(managedBackups.id, job.state.backupId as string))
    .get()
  if (!backup) throw new Error(`Backup ${job.state.backupId as string} is gone`)
  const dump = await new Response(deps().storage.get(service.projectId, backup.key)).blob()
  const { exitCode } = await run(incus, service.id, engine.backup!.restore!(await credentialsOf(service)), dump)
  if (exitCode !== 0) throw new Error(`The ${engine.title} restore exited with ${exitCode}`)
  await updateService(service.id, { status: 'available' })
  return { done: true }
}
