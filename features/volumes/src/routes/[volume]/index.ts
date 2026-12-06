import { Elysia, t } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { VolumeSettings } from '../../consts/schemas.const'
import { projectScope } from '@cloudhatch/feature-projects'
import { deleteVolume, getVolume, updateVolume } from '../../services/volumes.service'
import { attachRoute } from './attach.route'
import { detachRoute } from './detach.route'

export const volumeRoutes = new Elysia({ prefix: '/:volume' })
  .use(guard)
  .use(projectScope('volume'))
  .get('/', ({ projectId, params }) => getVolume(projectId, params.volume), { detail: { summary: 'Get a volume' } })
  .patch('/', async ({ projectId, params, body, principal, status }) => status(202, await updateVolume(projectId, params.volume, body, principal!.id)), {
    body: t.Partial(t.Object(VolumeSettings)),
    detail: { summary: 'Grow a volume or change its limits' },
  })
  .delete('/', async ({ projectId, params, principal, status }) => status(202, await deleteVolume(projectId, params.volume, principal!.id)), {
    detail: { summary: 'Delete a volume that is not attached' },
  })
  .use(attachRoute)
  .use(detachRoute)
