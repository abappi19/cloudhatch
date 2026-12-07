import { Elysia, t } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { projectScope } from '@cloudhatch/feature-projects'
import { deleteObject, listObjects } from '../../services/objects.service'

const params = t.Object({ project: t.String(), bucket: t.String() })

export const objectsRoute = new Elysia()
  .use(guard)
  .use(projectScope('bucket'))
  .get('/objects', ({ projectId, params, query }) => listObjects(projectId, params.bucket, query), {
    params,
    query: t.Object({
      prefix: t.Optional(t.String({ description: 'List under this prefix, such as `images/`' })),
      continuationToken: t.Optional(t.String({ description: 'The previous page’s `nextContinuationToken`' })),
    }),
    detail: { summary: "List a bucket's objects", description: 'One level at a time: the objects under the prefix and the folders below it.' },
  })
  .delete(
    '/objects',
    async ({ projectId, params, query, principal, status }) => status(204, await deleteObject(projectId, params.bucket, query.key, principal!.id)),
    {
      params,
      query: t.Object({ key: t.String({ minLength: 1, description: "The object's key" }) }),
      detail: { summary: 'Delete an object' },
    },
  )
