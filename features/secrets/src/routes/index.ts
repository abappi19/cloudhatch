import { Elysia, t } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { projectScope } from '@cloudhatch/feature-projects'
import { Secret, Value, detail } from '../consts/shapes.const'
import { createSecret, listSecrets } from '../services/secrets.service'
import { secretRoute } from './[secret]'

const params = t.Object({ project: t.String() })

// /v1/projects/:project/secrets
export const secretsRoute = new Elysia({ prefix: '/v1/projects/:project/secrets' })
  .use(guard)
  .use(projectScope('secrets'))
  .get('/', ({ params }) => listSecrets(params.project), {
    params,
    response: t.Array(Secret),
    detail: detail("List a project's secrets, without their values"),
  })
  .post(
    '/',
    async ({ params, body, principal, status }) => {
      const secret = await createSecret(params.project, body, principal)
      return secret === 'taken' ? status(409, `A secret named ${body.name} already exists`) : status(201, secret)
    },
    {
      params,
      body: t.Object({
        name: t.String({ pattern: '^[A-Za-z0-9/_+=.@-]{1,256}$', description: 'Letters, digits and / _ + = . @ -' }),
        description: t.Optional(t.String({ maxLength: 1024 })),
        value: Value,
      }),
      response: { 201: Secret, 409: t.String() },
      detail: detail('Create a secret, with its first value'),
    },
  )
  .use(secretRoute)
