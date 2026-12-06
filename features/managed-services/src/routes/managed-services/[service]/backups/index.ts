import { desc, eq, getTableColumns } from 'drizzle-orm'
import { Elysia, t } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { projectScope } from '@cloudhatch/feature-projects'
import { db } from '@cloudhatch/db'
import { Backup, detail } from '../../../../consts/shapes.const'
import { managedBackups } from '../../../../db/managed-services.schema'
import { findService, queueJob } from '../../../../services/services.service'
import { restoreRoute } from './[backup]/restore.route'

const params = t.Object({ project: t.String(), service: t.String() })
const { key: _, ...shown } = getTableColumns(managedBackups)

// /v1/projects/:project/managed-services/:service/backups
export const backupsRoute = new Elysia({ prefix: '/backups' })
  .use(guard)
  .use(projectScope('managed-service'))
  .get(
    '/',
    async ({ params, status }) => {
      if (!(await findService(params.project, params.service))) return status(404, 'Managed service not found')
      return db.select(shown).from(managedBackups).where(eq(managedBackups.serviceId, params.service)).orderBy(desc(managedBackups.createdAt))
    },
    { params, response: { 200: t.Array(Backup), 404: t.String() }, detail: detail('Managed services', "List a managed service's backups") },
  )
  .post(
    '/',
    async ({ params, principal, status }) => {
      const service = await findService(params.project, params.service)
      if (!service) return status(404, 'Managed service not found')
      if (service.status !== 'available') return status(409, 'The service must be available for this')
      await queueJob(service, 'backup', principal!.id, { trigger: 'manual' })
      return status(202, service)
    },
    { params, detail: detail('Managed services', 'Back up a managed service now') },
  )
  .use(restoreRoute)
