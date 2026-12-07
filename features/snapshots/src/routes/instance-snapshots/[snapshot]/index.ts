import { Elysia } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { projectScope } from '@cloudhatch/feature-projects'
import { deleteInstanceSnapshot, getInstanceSnapshot } from '../../../services/instance-snapshots.service'
import { restoreRoute } from './restore.route'

export const instanceSnapshotRoutes = new Elysia({ prefix: '/:snapshot' })
  .use(guard)
  .use(projectScope('snapshot'))
  .get('/', ({ projectId, params }) => getInstanceSnapshot(projectId, params.snapshot), { detail: { summary: 'Get an instance snapshot' } })
  .delete('/', async ({ projectId, params, principal, status }) => status(202, await deleteInstanceSnapshot(projectId, params.snapshot, principal!.id)), {
    detail: { summary: 'Delete an instance snapshot' },
  })
  .use(restoreRoute)
