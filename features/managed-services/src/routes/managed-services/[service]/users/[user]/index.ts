import { Elysia, t } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { projectScope } from '@cloudhatch/feature-projects'
import { detail } from '../../../../../consts/shapes.const'
import { PG_NAME } from '../../../../../services/postgres/psql.service'
import { dropUser } from '../../../../../services/postgres/users.service'
import { passwordRoute } from './password.route'

// /v1/projects/:project/managed-services/:service/users/:user
export const userRoute = new Elysia({ prefix: '/:user' })
  .use(guard)
  .use(projectScope('managed'))
  .delete(
    '/',
    async ({ params, principal, status }) => {
      await dropUser(params.project, params.service, params.user, principal)
      return status(204)
    },
    {
      params: t.Object({ project: t.String(), service: t.String(), user: t.String({ pattern: PG_NAME }) }),
      detail: detail('Managed services', 'Drop a PostgreSQL user'),
    },
  )
  .use(passwordRoute)
