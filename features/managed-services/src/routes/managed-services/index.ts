import { Elysia, t } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { publicUrl } from '@cloudhatch/core/utils/public-url'
import { projectScope } from '@cloudhatch/feature-projects'
import { EngineName, Retention, Service, SizeName, detail } from '../../consts/shapes.const'
import { createService, listServices } from '../../services/services.service'
import { serviceRoute } from './[service]'

// /v1/projects/:project/managed-services
export const managedServicesRoute = new Elysia({ prefix: '/managed-services' })
  .use(guard)
  .use(projectScope('managed'))
  .get('/', ({ params }) => listServices(params.project), {
    params: t.Object({ project: t.String() }),
    response: t.Array(Service),
    detail: detail('Managed services', 'List the managed services'),
  })
  .post(
    '/',
    async ({ params, body, principal, request, status }) => {
      // ponytail: the registry engine's storage in buckets isn't wired, so it can't be made yet; its code stays.
      if (body.engine === 'zot') return status(400, 'Container registries are not available yet.')
      // A registry sends its clients to this API's token service, at its public address.
      const result = await createService(params.project, body, principal!.id, publicUrl(request))
      if (result === 'version') return status(400, `${body.engine} has no version ${body.version} that can run`)
      if (result === 'taken') return status(409, `A managed service named ${body.name} already exists`)
      if (result === 'quota') return status(403, "The project's quotas have no room for it")
      return status(202, result)
    },
    {
      params: t.Object({ project: t.String() }),
      body: t.Object({
        name: t.String({ pattern: '^[a-z][a-z0-9-]{0,59}$', description: 'Lower-case letters, digits and dashes, starting with a letter' }),
        engine: EngineName,
        version: t.String({ description: "One of the engine's versions, such as `17` for PostgreSQL" }),
        size: SizeName,
        storageGb: t.Integer({ minimum: 1, maximum: 4096, default: 10 }),
        subnetId: t.String({ description: 'The subnet the service gets its private IP in' }),
        ...Retention,
      }),
      response: { 202: Service, 400: t.String(), 403: t.String(), 409: t.String() },
      detail: detail('Managed services', 'Create a managed service'),
    },
  )
  .use(serviceRoute)
