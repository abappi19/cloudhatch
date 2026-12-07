import { Elysia, t } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { projectScope } from '@cloudhatch/feature-projects'
import { attachVolume } from '../../services/attachments.service'

export const attachRoute = new Elysia()
  .use(guard)
  .use(projectScope('volume'))
  .post(
    '/attach',
    async ({ projectId, params, body, principal, status }) => status(202, await attachVolume(projectId, params.volume, body.instanceId, principal!.id)),
    {
      params: t.Object({ project: t.String(), volume: t.String() }),
      body: t.Object({ instanceId: t.String({ description: 'The instance to attach the volume to, a VM' }) }),
      detail: { summary: 'Attach a volume to an instance' },
    },
  )
