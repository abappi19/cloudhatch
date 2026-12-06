import { Elysia, t } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { projectScope } from '@cloudhatch/feature-projects'
import { restoreInstanceSnapshot } from '../../../services/instance-snapshots.service'

export const restoreRoute = new Elysia()
  .use(guard)
  .use(projectScope('snapshot'))
  .post('/restore', async ({ projectId, params, principal, status }) => status(202, await restoreInstanceSnapshot(projectId, params.snapshot, principal!.id)), {
    params: t.Object({ project: t.String(), snapshot: t.String() }),
    detail: { summary: 'Roll a stopped instance back to a snapshot' },
  })
