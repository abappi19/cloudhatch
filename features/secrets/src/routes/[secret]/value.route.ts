import { Elysia, t } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { can, projectScope } from '@cloudhatch/feature-projects'
import { detail } from '../../consts/shapes.const'
import { readValue } from '../../services/secrets.service'

// /v1/projects/:project/secrets/:secret/value
export const valueRoute = new Elysia()
  .use(guard)
  .use(projectScope('secrets'))
  .get(
    '/value',
    async ({ params, query, principal, status }) => {
      if (!(await can(principal, params.project, 'secret.read'))) return status(403, "Your role on this project doesn't allow secret.read.")
      return (await readValue(params.project, params.secret, query.version, principal)) ?? status(404, 'Secret or version not found')
    },
    {
      params: t.Object({ project: t.String(), secret: t.String() }),
      query: t.Object({ version: t.Optional(t.Integer({ minimum: 1, description: 'The newest when left out' })) }),
      response: { 200: t.Object({ version: t.Integer(), value: t.String() }), 403: t.String(), 404: t.String() },
      detail: detail("Read a secret's value; the read is logged"),
    },
  )
