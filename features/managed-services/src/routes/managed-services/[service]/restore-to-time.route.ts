import { Elysia, t } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { publicUrl } from '@cloudhatch/core/utils/public-url'
import { projectScope } from '@cloudhatch/feature-projects'
import { engines, type EngineName, type Size } from '@cloudhatch/managed'
import { Service, detail } from '../../../consts/shapes.const'
import { createService, findService } from '../../../services/services.service'

// /v1/projects/:project/managed-services/:service/restore-to-time
export const restoreToTimeRoute = new Elysia()
  .use(guard)
  .use(projectScope('managed'))
  .post(
    '/restore-to-time',
    async ({ params, body, principal, request, status }) => {
      const source = await findService(params.project, params.service)
      if (!source) return status(404, 'Managed service not found')
      if (!engines[source.engine as EngineName].pointInTime) return status(400, `A ${source.engine} service has no point-in-time recovery`)
      if (body.time.getTime() < source.createdAt.getTime() || body.time.getTime() > Date.now()) return status(400, 'Pick a time since the service was made')
      const input = {
        name: body.name,
        engine: source.engine as EngineName,
        version: source.version,
        size: source.size as Size,
        storageGb: source.storageGb,
        subnetId: source.subnetId,
      }
      const result = await createService(params.project, input, principal!.id, publicUrl(request), {
        serviceId: source.id,
        time: body.time.toISOString(),
      })
      if (result === 'version') return status(400, `${source.engine} version ${source.version} can't run`)
      if (result === 'taken') return status(409, `A managed service named ${body.name} already exists`)
      if (result === 'quota') return status(403, "The project's quotas have no room for it")
      return status(202, result)
    },
    {
      params: t.Object({ project: t.String(), service: t.String() }),
      body: t.Object({
        name: t.String({ pattern: '^[a-z][a-z0-9-]{0,59}$', description: 'The new service' }),
        time: t.Date({ description: 'The moment to restore to, since the source was made' }),
      }),
      response: { 202: Service, 400: t.String(), 403: t.String(), 404: t.String(), 409: t.String() },
      detail: detail('Managed services', "Make a new PostgreSQL service from this one's backups and WAL, as it was at a point in time"),
    },
  )
