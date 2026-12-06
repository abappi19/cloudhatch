import { Elysia, t } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { projectScope } from '@cloudhatch/feature-projects'
import { presign } from '../../services/usage.service'

export const presignRoute = new Elysia()
  .use(guard)
  .use(projectScope('bucket'))
  .post('/presign', ({ projectId, params, body }) => presign(projectId, params.bucket, body), {
    params: t.Object({ project: t.String(), bucket: t.String() }),
    body: t.Object({
      key: t.String({ minLength: 1, maxLength: 1024, description: "The object's key" }),
      method: t.Union([t.Literal('GET'), t.Literal('PUT')], { description: 'GET to download the object, PUT to upload it' }),
      expiresIn: t.Integer({ minimum: 1, maximum: 604800, default: 3600, description: 'Seconds the URL works for, up to 7 days' }),
    }),
    detail: { summary: 'Make a presigned URL for one object' },
  })
