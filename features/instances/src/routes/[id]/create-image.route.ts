import { guard } from '@cloudhatch/core/middlewares/guard'
import { Elysia, t } from 'elysia'
import { createImage } from '@cloudhatch/feature-images'
import { projectScope } from '@cloudhatch/feature-projects'
import { findInstance } from '../../services/instances/instances.service'

export const createImageRoute = new Elysia()
  .use(guard)
  .use(projectScope('instance'))
  .post(
    '/:id/create-image',
    async ({ projectId, params, body, principal, status }) => {
      const instance = await findInstance(projectId, params.id)
      if (!instance) return status(404, 'Instance not found')
      if (instance.state !== 'stopped' || !instance.nodeId) return status(409, 'Stop the instance before making an image from it')
      const image = await createImage(projectId, {
        ...body,
        instance: { id: instance.id, nodeId: instance.nodeId, vm: instance.kind === 'vm' },
        actor: principal!.id,
      })
      return status(202, image)
    },
    {
      body: t.Object({ name: t.String({ minLength: 1, maxLength: 255 }), description: t.Optional(t.String({ maxLength: 1024 })) }),
      detail: { tags: ['Compute'], summary: 'Make an image from a stopped instance' },
    },
  )
