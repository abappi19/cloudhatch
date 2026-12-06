import { Elysia, t } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { Service, detail } from '../../../consts/shapes.const'
import { projectScope } from '../../../middlewares/project.middleware'
import { answerChange, requestChange } from '../../../services/services.service'

// /v1/projects/:project/managed-services/:service/start
export const startRoute = new Elysia()
  .use(guard)
  .use(projectScope)
  .post(
    '/start',
    async ({ params, principal }) =>
      answerChange(
        params.project,
        params.service,
        await requestChange(params.project, params.service, ['stopped'], 'starting', 'start', principal!.id),
        'stopped',
      ),
    {
      params: t.Object({ project: t.String(), service: t.String() }),
      response: { 202: Service, 404: t.String(), 409: t.String() },
      detail: detail('Managed services', 'Start a stopped managed service'),
    },
  )
