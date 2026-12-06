import { Elysia, t } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { VolumeSettings } from '../consts/schemas.const'
import { projectScope } from '../middlewares/project.middleware'
import { createVolume, listVolumes } from '../services/volumes.service'
import { volumeRoutes } from './[volume]'

export const volumesRoutes = new Elysia({ prefix: '/v1/projects/:project/volumes', tags: ['Volumes'] })
  .use(guard)
  .use(projectScope)
  .get('/', ({ project }) => listVolumes(project.id), { detail: { summary: 'List volumes' } })
  .post('/', async ({ project, body, principal, status }) => status(202, await createVolume(project.id, body, principal!.id)), {
    body: t.Object({ name: t.String({ pattern: '^[a-z][a-z0-9-]{0,62}$', description: 'Lowercase letters, digits and dashes' }), ...VolumeSettings }),
    detail: { summary: 'Create a block volume' },
  })
  .use(volumeRoutes)
