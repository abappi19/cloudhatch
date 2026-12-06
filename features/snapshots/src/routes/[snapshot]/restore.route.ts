import { Elysia, t } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { projectScope } from '../../middlewares/project.middleware'
import { restoreSnapshot } from '../../services/snapshots.service'

export const restoreRoute = new Elysia()
  .use(guard)
  .use(projectScope)
  .post('/restore', async ({ project, params, principal, status }) => status(202, await restoreSnapshot(project.id, params.snapshot, principal!.id)), {
    params: t.Object({ project: t.String(), snapshot: t.String() }),
    detail: { summary: 'Roll a detached volume back to a snapshot' },
  })
