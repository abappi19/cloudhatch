import { Elysia, t } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { projectScope } from '@cloudhatch/feature-projects'
import { removeGrant, setGrant } from '../../../services/grants.service'

const params = t.Object({ project: t.String(), bucket: t.String(), key: t.String({ description: 'An access key ID' }) })

export const grantRoute = new Elysia()
  .use(guard)
  .use(projectScope('bucket'))
  .put('/:key', ({ projectId, params, body, principal }) => setGrant(projectId, params.bucket, params.key, body.access, principal!.id), {
    params,
    body: t.Object({ access: t.Union([t.Literal('read'), t.Literal('read-write')]) }),
    detail: { summary: 'Give an access key read or read-write access to a bucket' },
  })
  .delete('/:key', async ({ projectId, params, principal, status }) => status(204, await removeGrant(projectId, params.bucket, params.key, principal!.id)), {
    params,
    detail: { summary: "Take an access key's access to a bucket away" },
  })
