import { Elysia } from 'elysia'
import { listBackups } from '@cloudhatch/backup/backup'
import { guard, isClusterAdmin } from '@cloudhatch/core/middlewares/guard'
import { BACKUP_DIR } from '../consts/operations.const'
import { scheduleBackups } from '../services/backups.service'
import { clusterHealth } from '../services/health.service'

const detail = (summary: string) => ({ tags: ['Operations'], summary })

// /v1/cluster: cluster-wide, for cluster admins only.
export const clusterRoute = new Elysia({ prefix: '/v1/cluster' })
  .use(guard)
  .onBeforeHandle(({ principal, status }) => {
    if (!isClusterAdmin(principal)) return status(403, { message: 'Only a cluster admin can see the cluster.' })
  })
  .get('/health', () => clusterHealth(), { detail: detail("The cluster's health: nodes, services, the job queue, failed jobs and the last backup") })
  .get('/backups', () => listBackups(BACKUP_DIR).map(({ name, size, createdAt }) => ({ name, size, createdAt })), {
    detail: detail("List the control plane's database backups, newest first"),
  })
  .post(
    '/backups',
    async ({ principal, status }) => {
      await scheduleBackups({ now: true, actor: principal!.id })
      return status(202)
    },
    { detail: detail('Back up the database now; the backup shows in the list when done') },
  )
