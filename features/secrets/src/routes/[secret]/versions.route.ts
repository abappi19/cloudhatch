import { Elysia, t } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { projectScope } from '@cloudhatch/feature-projects'
import { Secret, Value, detail } from '../../consts/shapes.const'
import { addVersion } from '../../services/secrets.service'

// /v1/projects/:project/secrets/:secret/versions
export const versionsRoute = new Elysia()
  .use(guard)
  .use(projectScope('secrets'))
  .post(
    '/versions',
    async ({ params, body, principal, status }) => {
      const secret = await addVersion(params.project, params.secret, body.value, principal)
      return secret ? status(201, secret) : status(404, 'Secret not found')
    },
    {
      params: t.Object({ project: t.String(), secret: t.String() }),
      body: t.Object({ value: Value }),
      response: { 201: Secret, 404: t.String() },
      detail: detail('Add a new value to a secret, which reads get from now on'),
    },
  )
