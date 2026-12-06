import { Elysia, t } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { projectScope } from '@cloudhatch/feature-projects'
import { detail } from '../../../../consts/shapes.const'
import { createDatabase, dropDatabase, listDatabases } from '../../../../services/sql/databases.service'
import { SQL_NAME } from '../../../../services/sql/sql.service'

const params = t.Object({ project: t.String(), service: t.String() })
const Database = t.Object({ name: t.String(), owner: t.String() })
const Name = t.String({ pattern: SQL_NAME, description: 'Lower-case letters, digits and underscores' })

// /v1/projects/:project/managed-services/:service/databases
export const databasesRoute = new Elysia({ prefix: '/databases' })
  .use(guard)
  .use(projectScope('managed'))
  .get('/', ({ params }) => listDatabases(params.project, params.service), {
    params,
    response: t.Array(Database),
    detail: detail('Managed services', "List an SQL service's databases"),
  })
  .post('/', async ({ params, body, principal, status }) => status(201, await createDatabase(params.project, params.service, body, principal)), {
    params,
    body: t.Object({ name: Name, owner: t.Optional(t.String({ pattern: SQL_NAME, description: 'The user who owns it; the admin by default' })) }),
    response: { 201: Database },
    detail: detail('Managed services', 'Create a database in an SQL service (PostgreSQL or MariaDB)'),
  })
  .delete(
    '/:database',
    async ({ params, principal, status }) => {
      await dropDatabase(params.project, params.service, params.database, principal)
      return status(204)
    },
    {
      params: t.Object({ project: t.String(), service: t.String(), database: Name }),
      detail: detail('Managed services', 'Drop a database, closing its connections'),
    },
  )
