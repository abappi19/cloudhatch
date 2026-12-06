import { Elysia, t } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { projectScope } from '@cloudhatch/feature-projects'
import { Service, SizeName, detail } from '../../../consts/shapes.const'
import { answerChange, requestChange } from '../../../services/services.service'

// /v1/projects/:project/managed-services/:service/resize
export const resizeRoute = new Elysia()
  .use(guard)
  .use(projectScope('managed-service'))
  .post(
    '/resize',
    async ({ params, body, principal }) =>
      answerChange(
        params.project,
        params.service,
        await requestChange(params.project, params.service, ['available'], 'resizing', 'resize', principal!.id, { size: body.size }),
        'available',
      ),
    {
      params: t.Object({ project: t.String(), service: t.String() }),
      body: t.Object({ size: SizeName }),
      response: { 202: Service, 404: t.String(), 409: t.String() },
      detail: detail('Managed services', "Change a managed service's size, while it runs"),
    },
  )
