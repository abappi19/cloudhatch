import { Elysia, t } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { VolumeSettings } from '../consts/schemas.const'
import { projectScope } from '@cloudhatch/feature-projects'
import { createVolume, listVolumes } from '../services/volumes.service'
import { volumeRoutes } from './[volume]'

export const volumesRoutes = new Elysia({ prefix: '/v1/projects/:project/volumes', tags: ['Volumes'] })
  .use(guard)
  .use(projectScope('volume'))
  .get('/', ({ projectId }) => listVolumes(projectId), { detail: { summary: 'List volumes' } })
  .post('/', async ({ projectId, body, principal, status }) => status(202, await createVolume(projectId, body, principal!.id)), {
    body: t.Object({
      name: t.String({ pattern: '^[a-z][a-z0-9-]{0,62}$', description: 'Lowercase letters, digits and dashes' }),
      instanceId: t.Optional(t.String({ description: "Make the volume on this instance's node, so it can attach to it" })),
      format: t.Optional(
        t.Union([t.Literal('block'), t.Literal('filesystem')], { description: 'block (the default) attaches to VMs only; filesystem to containers and VMs' }),
      ),
      ...VolumeSettings,
    }),
    detail: { summary: 'Create a volume' },
  })
  .use(volumeRoutes)
