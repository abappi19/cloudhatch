import { Elysia, t } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { projectScope } from '@cloudhatch/feature-projects'
import { detachVolume } from '../../services/attachments.service'

export const detachRoute = new Elysia()
  .use(guard)
  .use(projectScope('volume'))
  .post('/detach', async ({ projectId, params, principal, status }) => status(202, await detachVolume(projectId, params.volume, principal!.id)), {
    params: t.Object({ project: t.String(), volume: t.String() }),
    detail: { summary: 'Detach a volume from its instance' },
  })
