import { Elysia, t } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { projectScope } from '@cloudhatch/feature-projects'
import { Secret, detail } from '../../consts/shapes.const'
import { deleteSecret, getSecret } from '../../services/secrets.service'
import { valueRoute } from './value.route'
import { versionsRoute } from './versions.route'

const params = t.Object({ project: t.String(), secret: t.String() })

// /v1/projects/:project/secrets/:secret
export const secretRoute = new Elysia({ prefix: '/:secret' })
  .use(guard)
  .use(projectScope('secrets'))
  .get('/', async ({ params, status }) => (await getSecret(params.project, params.secret)) ?? status(404, 'Secret not found'), {
    params,
    response: { 200: t.Composite([Secret, t.Object({ versions: t.Array(t.Object({ version: t.Integer(), createdAt: t.Date() })) })]), 404: t.String() },
    detail: detail('Get a secret and its versions, without their values'),
  })
  .delete(
    '/',
    async ({ params, principal, status }) => ((await deleteSecret(params.project, params.secret, principal)) ? status(204) : status(404, 'Secret not found')),
    {
      params,
      detail: detail('Delete a secret and every version of it'),
    },
  )
  .use(versionsRoute)
  .use(valueRoute)
