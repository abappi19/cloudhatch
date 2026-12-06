import { Elysia, t } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { projectScope } from '@cloudhatch/feature-projects'
import { detail } from '../../../../consts/shapes.const'
import { SQL_NAME } from '../../../../services/sql/sql.service'
import { createUser, listUsers } from '../../../../services/sql/users.service'
import { userRoute } from './[user]'

const params = t.Object({ project: t.String(), service: t.String() })
const UserPassword = t.Object({ name: t.String(), password: t.String({ description: 'Shown this once' }) })

// /v1/projects/:project/managed-services/:service/users
export const usersRoute = new Elysia({ prefix: '/users' })
  .use(guard)
  .use(projectScope('managed'))
  .get('/', ({ params }) => listUsers(params.project, params.service), {
    params,
    response: t.Array(t.Object({ name: t.String() })),
    detail: detail('Managed services', "List an SQL service's users"),
  })
  .post('/', async ({ params, body, principal, status }) => status(201, await createUser(params.project, params.service, body.name, principal)), {
    params,
    body: t.Object({ name: t.String({ pattern: SQL_NAME, description: 'Lower-case letters, digits and underscores' }) }),
    response: { 201: UserPassword },
    detail: detail('Managed services', 'Create a database user, with a generated password shown once'),
  })
  .use(userRoute)
