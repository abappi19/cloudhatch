import { Elysia, t } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { projectScope } from '@cloudhatch/feature-projects'
import { Retention, Service, detail } from '../../../consts/shapes.const'
import { answerChange, findService, requestChange, setRetention } from '../../../services/services.service'
import { backupsRoute } from './backups'
import { databasesRoute } from './databases'
import { queuesRoute } from './queues'
import { topicsRoute } from './topics'
import { usersRoute } from './users'
import { credentialsRoute } from './credentials.route'
import { hostnameRoute } from './hostname.route'
import { restoreToTimeRoute } from './restore-to-time.route'
import { resizeRoute } from './resize.route'
import { startRoute } from './start.route'
import { stopRoute } from './stop.route'

const params = t.Object({ project: t.String(), service: t.String() })

// /v1/projects/:project/managed-services/:service
export const serviceRoute = new Elysia({ prefix: '/:service' })
  .use(guard)
  .use(projectScope('managed'))
  .get('/', async ({ params, status }) => (await findService(params.project, params.service)) ?? status(404, 'Managed service not found'), {
    params,
    response: { 200: Service, 404: t.String() },
    detail: detail('Managed services', 'Get a managed service'),
  })
  .patch(
    '/',
    async ({ params, body, principal, status }) =>
      (await setRetention(params.project, params.service, body, principal)) ?? status(404, 'Managed service not found'),
    {
      params,
      body: t.Object(Retention),
      response: { 200: Service, 404: t.String() },
      detail: detail('Managed services', "Change how long a managed service's daily backups are kept"),
    },
  )
  .delete(
    '/',
    async ({ params, query, principal }) => {
      const state = { skipFinalBackup: query.skipFinalBackup ?? false }
      const service = await requestChange(params.project, params.service, ['available', 'stopped', 'failed'], 'deleting', 'delete', principal!.id, state)
      return answerChange(params.project, params.service, service, 'available, stopped or failed')
    },
    {
      params,
      query: t.Object({ skipFinalBackup: t.Optional(t.Boolean({ description: 'Delete without taking a last backup' })) }),
      response: { 202: Service, 404: t.String(), 409: t.String() },
      detail: detail('Managed services', 'Delete a managed service, after a final backup'),
    },
  )
  .use(startRoute)
  .use(stopRoute)
  .use(resizeRoute)
  .use(credentialsRoute)
  .use(hostnameRoute)
  .use(restoreToTimeRoute)
  .use(backupsRoute)
  .use(databasesRoute)
  .use(usersRoute)
  .use(queuesRoute)
  .use(topicsRoute)
