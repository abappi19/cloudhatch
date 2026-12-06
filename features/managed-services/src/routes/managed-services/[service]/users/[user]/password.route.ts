import { Elysia, t } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { projectScope } from '@cloudhatch/feature-projects'
import { detail } from '../../../../../consts/shapes.const'
import { SQL_NAME } from '../../../../../services/sql/sql.service'
import { resetPassword } from '../../../../../services/sql/users.service'

// /v1/projects/:project/managed-services/:service/users/:user/password
export const passwordRoute = new Elysia()
  .use(guard)
  .use(projectScope('managed'))
  .post('/password', ({ params, principal }) => resetPassword(params.project, params.service, params.user, principal), {
    params: t.Object({ project: t.String(), service: t.String(), user: t.String({ pattern: SQL_NAME }) }),
    response: t.Object({ name: t.String(), password: t.String({ description: 'Shown this once' }) }),
    detail: detail('Managed services', "Reset a database user's password to a new generated one, shown once"),
  })
