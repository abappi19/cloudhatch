import { Elysia } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { projectScope } from '@cloudhatch/feature-projects'
import { deleteSnapshot, getSnapshot } from '../../../services/snapshots.service'
import { restoreRoute } from './restore.route'

export const snapshotRoutes = new Elysia({ prefix: '/:snapshot' })
  .use(guard)
  .use(projectScope('snapshot'))
  .get('/', ({ projectId, params }) => getSnapshot(projectId, params.snapshot), { detail: { summary: 'Get a snapshot' } })
  .delete('/', async ({ projectId, params, principal, status }) => status(202, await deleteSnapshot(projectId, params.snapshot, principal!.id)), {
    detail: { summary: 'Delete a snapshot' },
  })
  .use(restoreRoute)
