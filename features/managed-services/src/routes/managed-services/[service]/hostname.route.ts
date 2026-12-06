import { Elysia, t } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { record } from '@cloudhatch/feature-iam'
import { projectScope } from '@cloudhatch/feature-projects'
import { engines, type EngineName } from '@cloudhatch/managed'
import { Service, detail } from '../../../consts/shapes.const'
import { deps } from '../../../services/deps.service'
import { findService, queueJob, updateService } from '../../../services/services.service'

const params = t.Object({ project: t.String(), service: t.String() })

// /v1/projects/:project/managed-services/:service/hostname
export const hostnameRoute = new Elysia()
  .use(guard)
  .use(projectScope('managed'))
  .put(
    '/hostname',
    async ({ params, body, principal, status }) => {
      const service = await findService(params.project, params.service)
      if (!service) return status(404, 'Managed service not found')
      // ponytail: the edge doesn't serve managed services at a hostname yet; refused until it does.
      return status(400, 'Publishing a managed service at a hostname is not available yet.')
      if (!engines[service.engine as EngineName].https) return status(400, `A ${service.engine} service can't be published at a hostname`)
      if (!(await deps().ownsZone(params.project, body.hostname))) return status(403, "The hostname must be in one of the project's DNS zones")
      await updateService(service.id, { hostname: body.hostname.toLowerCase(), certificate: null, privateKey: null, certificateExpiresAt: null })
      await queueJob(service, 'publish', principal!.id)
      await record(principal, {
        projectId: params.project,
        resourceType: 'managed-service',
        resourceId: service.id,
        action: 'managed.hostname.set',
        message: body.hostname,
      })
      return status(202, (await findService(params.project, params.service))!)
    },
    {
      params,
      body: t.Object({
        hostname: t.String({ format: 'hostname', maxLength: 253, description: "A name in one of the project's DNS zones, such as `registry.example.com`" }),
      }),
      response: { 202: Service, 400: t.String(), 403: t.String(), 404: t.String() },
      detail: detail('Managed services', 'Publish a registry over HTTPS at a hostname, with a certificate from ACME'),
    },
  )
  .delete(
    '/hostname',
    async ({ params, principal, status }) => {
      const service = await findService(params.project, params.service)
      if (!service?.hostname) return status(404, 'The service has no hostname')
      await updateService(service.id, { hostname: null, certificate: null, privateKey: null, certificateExpiresAt: null })
      await queueJob(service, 'publish', principal!.id)
      await record(principal, { projectId: params.project, resourceType: 'managed-service', resourceId: service.id, action: 'managed.hostname.remove' })
      return status(204)
    },
    { params, detail: detail('Managed services', 'Stop publishing a registry at its hostname') },
  )
