import { Elysia, t } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { projectScope } from '@cloudhatch/feature-projects'
import { Service, detail } from '../../../consts/shapes.const'
import { answerChange, findService, requestChange } from '../../../services/services.service'
import { backupsRoute } from './backups'
import { credentialsRoute } from './credentials.route'
import { resizeRoute } from './resize.route'
import { startRoute } from './start.route'
import { stopRoute } from './stop.route'

const params = t.Object({ project: t.String(), service: t.String() })

// /v1/projects/:project/managed-services/:service
export const serviceRoute = new Elysia({ prefix: '/:service' })
  .use(guard)
  .use(projectScope('managed-service'))
  .get('/', async ({ params, status }) => (await findService(params.project, params.service)) ?? status(404, 'Managed service not found'), {
    params,
    response: { 200: Service, 404: t.String() },
    detail: detail('Managed services', 'Get a managed service'),
  })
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
  .use(backupsRoute)
