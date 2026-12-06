import { Elysia } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { projectScope } from '@cloudhatch/feature-projects'
import { deleteImage, findImage, listImages } from '../services/images.service'

const detail = (summary: string) => ({ tags: ['Compute'], summary })

export const imagesRoute = new Elysia({ prefix: '/v1/projects/:project/images' })
  .use(guard)
  .use(projectScope('image'))
  .get('/', ({ projectId }) => listImages(projectId), { detail: detail('List the public images and the project’s own') })
  .get('/:id', async ({ projectId, params, status }) => (await findImage(projectId, params.id)) ?? status(404, 'Image not found'), {
    detail: detail('Get an image'),
  })
  .delete(
    '/:id',
    async ({ projectId, params, principal, status }) => {
      const image = await deleteImage(projectId, params.id, principal!.id)
      if (image === 'public') return status(400, 'A public image cannot be deleted')
      return image ? status(202, image) : status(404, 'Image not found')
    },
    { detail: detail('Delete one of the project’s images') },
  )
