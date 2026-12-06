import { Elysia, t } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { projectScope } from '@cloudhatch/feature-projects'
import { Service, detail } from '../../../consts/shapes.const'
import { answerChange, requestChange } from '../../../services/services.service'

// /v1/projects/:project/managed-services/:service/stop
export const stopRoute = new Elysia()
  .use(guard)
  .use(projectScope('managed-service'))
  .post(
    '/stop',
    async ({ params, principal }) =>
      answerChange(
        params.project,
        params.service,
        await requestChange(params.project, params.service, ['available'], 'stopping', 'stop', principal!.id),
        'available',
      ),
    {
      params: t.Object({ project: t.String(), service: t.String() }),
      response: { 202: Service, 404: t.String(), 409: t.String() },
      detail: detail('Managed services', 'Stop a managed service, keeping its data'),
    },
  )
