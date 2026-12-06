import { Elysia, t } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { projectScope } from '@cloudhatch/feature-projects'
import { Service, SizeName, detail } from '../../../consts/shapes.const'
import type { Size } from '@cloudhatch/managed'
import { giveQuota, resizeDelta, takeQuota } from '../../../services/quota.service'
import { answerChange, findService, requestChange } from '../../../services/services.service'

// /v1/projects/:project/managed-services/:service/resize
export const resizeRoute = new Elysia()
  .use(guard)
  .use(projectScope('managed'))
  .post(
    '/resize',
    async ({ params, body, principal, status }) => {
      const service = await findService(params.project, params.service)
      if (!service) return status(404, 'Managed service not found')
      // A bigger size takes its quota now; a smaller one gives back once the resize is done.
      const delta = resizeDelta(service.size as Size, body.size)
      if (!(await takeQuota(params.project, delta))) return status(403, "The project's quotas have no room for that size")
      const state = { size: body.size, from: service.size }
      const changed = await requestChange(params.project, params.service, ['available'], 'resizing', 'resize', principal!.id, state)
      if (!changed) await giveQuota(params.project, delta)
      return answerChange(params.project, params.service, changed, 'available')
    },
    {
      params: t.Object({ project: t.String(), service: t.String() }),
      body: t.Object({ size: SizeName }),
      response: { 202: Service, 403: t.String(), 404: t.String(), 409: t.String() },
      detail: detail('Managed services', "Change a managed service's size, while it runs"),
    },
  )
