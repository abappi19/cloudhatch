import { Elysia, t } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { projectScope } from '../../middlewares/project.middleware'
import { detachVolume } from '../../services/attachments.service'

export const detachRoute = new Elysia()
  .use(guard)
  .use(projectScope)
  .post('/detach', async ({ project, params, principal, status }) => status(202, await detachVolume(project.id, params.volume, principal!.id)), {
    params: t.Object({ project: t.String(), volume: t.String() }),
    detail: { summary: 'Detach a volume from its instance' },
  })
