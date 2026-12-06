import { Elysia, t } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { projectScope } from '@cloudhatch/feature-projects'
import { createInstanceSnapshot, listInstanceSnapshots } from '../../services/instance-snapshots.service'
import { instanceSnapshotRoutes } from './[snapshot]'

export const instanceSnapshotsRoutes = new Elysia({ prefix: '/instance-snapshots', tags: ['Snapshots'] })
  .use(guard)
  .use(projectScope('snapshot'))
  .get('/', ({ projectId, query }) => listInstanceSnapshots(projectId, query.instanceId), {
    query: t.Object({ instanceId: t.Optional(t.String({ description: 'Only the snapshots of this instance' })) }),
    detail: { summary: 'List instance snapshots' },
  })
  .post('/', async ({ projectId, body, principal, status }) => status(202, await createInstanceSnapshot(projectId, body, principal!.id)), {
    body: t.Object({ instanceId: t.String(), name: t.String({ pattern: '^[a-z][a-z0-9-]{0,62}$', description: 'Lowercase letters, digits and dashes' }) }),
    detail: { summary: "Take a snapshot of an instance's disk and settings" },
  })
  .use(instanceSnapshotRoutes)
