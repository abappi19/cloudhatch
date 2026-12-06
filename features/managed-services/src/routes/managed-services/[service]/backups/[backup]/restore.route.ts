import { and, eq } from 'drizzle-orm'
import { Elysia, t } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { projectScope } from '@cloudhatch/feature-projects'
import { db } from '@cloudhatch/db'
import { engines, type EngineName } from '@cloudhatch/managed'
import { Service, detail } from '../../../../../consts/shapes.const'
import { managedBackups } from '../../../../../db/managed-services.schema'
import { answerChange, findService, requestChange } from '../../../../../services/services.service'

// /v1/projects/:project/managed-services/:service/backups/:backup/restore
export const restoreRoute = new Elysia()
  .use(guard)
  .use(projectScope('managed-service'))
  .post(
    '/:backup/restore',
    async ({ params, principal, status }) => {
      const service = await findService(params.project, params.service)
      if (!service) return status(404, 'Managed service not found')
      if (!engines[service.engine as EngineName].backup?.restore) return status(400, `${service.engine} backups can't be restored in place`)
      const backup = await db
        .select({ id: managedBackups.id })
        .from(managedBackups)
        .where(and(eq(managedBackups.serviceId, service.id), eq(managedBackups.id, params.backup)))
        .get()
      if (!backup) return status(404, 'Backup not found')
      const changed = await requestChange(params.project, service.id, ['available'], 'restoring', 'restore', principal!.id, { backupId: backup.id })
      return answerChange(params.project, service.id, changed, 'available')
    },
    {
      params: t.Object({ project: t.String(), service: t.String(), backup: t.String() }),
      response: { 202: Service, 400: t.String(), 404: t.String(), 409: t.String() },
      detail: detail('Managed services', 'Restore a backup into its managed service, replacing its data'),
    },
  )
