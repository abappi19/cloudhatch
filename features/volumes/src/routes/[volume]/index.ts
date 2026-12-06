import { Elysia, t } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { VolumeSettings } from '../../consts/schemas.const'
import { projectScope } from '../../middlewares/project.middleware'
import { deleteVolume, getVolume, updateVolume } from '../../services/volumes.service'
import { attachRoute } from './attach.route'
import { detachRoute } from './detach.route'

export const volumeRoutes = new Elysia({ prefix: '/:volume' })
  .use(guard)
  .use(projectScope)
  .get('/', ({ project, params }) => getVolume(project.id, params.volume), { detail: { summary: 'Get a volume' } })
  .patch('/', async ({ project, params, body, principal, status }) => status(202, await updateVolume(project.id, params.volume, body, principal!.id)), {
    body: t.Partial(t.Object(VolumeSettings)),
    detail: { summary: 'Grow a volume or change its limits' },
  })
  .delete('/', async ({ project, params, principal, status }) => status(202, await deleteVolume(project.id, params.volume, principal!.id)), {
    detail: { summary: 'Delete a volume that is not attached' },
  })
  .use(attachRoute)
  .use(detachRoute)
