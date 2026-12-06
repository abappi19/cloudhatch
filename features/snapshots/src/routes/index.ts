import { Elysia, t } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { projectScope } from '../middlewares/project.middleware'
import { createSnapshot, listSnapshots } from '../services/snapshots.service'
import { snapshotRoutes } from './[snapshot]'

export const snapshotsRoutes = new Elysia({ prefix: '/v1/projects/:project/snapshots', tags: ['Snapshots'] })
  .use(guard)
  .use(projectScope)
  .get('/', ({ project, query }) => listSnapshots(project.id, query.volumeId), {
    query: t.Object({ volumeId: t.Optional(t.String({ description: 'Only the snapshots of this volume' })) }),
    detail: { summary: 'List snapshots' },
  })
  .post('/', async ({ project, body, principal, status }) => status(202, await createSnapshot(project.id, body, principal!.id)), {
    body: t.Object({ volumeId: t.String(), name: t.String({ pattern: '^[a-z][a-z0-9-]{0,62}$', description: 'Lowercase letters, digits and dashes' }) }),
    detail: { summary: 'Take a snapshot of a volume' },
  })
  .use(snapshotRoutes)
