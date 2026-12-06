import { Elysia, t } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { projectScope } from '@cloudhatch/feature-projects'
import { detail } from '../../../../../consts/shapes.const'
import { PG_NAME } from '../../../../../services/postgres/psql.service'
import { resetPassword } from '../../../../../services/postgres/users.service'

// /v1/projects/:project/managed-services/:service/users/:user/password
export const passwordRoute = new Elysia()
  .use(guard)
  .use(projectScope('managed'))
  .post('/password', ({ params, principal }) => resetPassword(params.project, params.service, params.user, principal), {
    params: t.Object({ project: t.String(), service: t.String(), user: t.String({ pattern: PG_NAME }) }),
    response: t.Object({ name: t.String(), password: t.String({ description: 'Shown this once' }) }),
    detail: detail('Managed services', "Reset a PostgreSQL user's password to a new generated one, shown once"),
  })
