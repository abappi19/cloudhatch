import { Elysia } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { projectScope } from '../../middlewares/project.middleware'
import { deleteSnapshot, getSnapshot } from '../../services/snapshots.service'
import { restoreRoute } from './restore.route'

export const snapshotRoutes = new Elysia({ prefix: '/:snapshot' })
  .use(guard)
  .use(projectScope)
  .get('/', ({ project, params }) => getSnapshot(project.id, params.snapshot), { detail: { summary: 'Get a snapshot' } })
  .delete('/', async ({ project, params, principal, status }) => status(202, await deleteSnapshot(project.id, params.snapshot, principal!.id)), {
    detail: { summary: 'Delete a snapshot' },
  })
  .use(restoreRoute)
