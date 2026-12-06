import { and, eq } from 'drizzle-orm'
import { Elysia, t } from 'elysia'
import { guard, type Principal } from '@cloudhatch/core/middlewares/guard'
import { db } from '@cloudhatch/db'
import { isAdmin, projectMembers, record } from '@cloudhatch/feature-iam'
import { engines, type EngineName } from '@cloudhatch/managed'
import { detail } from '../../../consts/shapes.const'
import { projectScope } from '../../../middlewares/project.middleware'
import { credentialsOf, loadService } from '../../../services/services.service'

// ponytail: an inline role check until features/projects exports `can()`.
const mayReveal = async (principal: Principal, projectId: string) =>
  isAdmin(principal) ||
  (principal.kind === 'user' &&
    (
      await db
        .select({ role: projectMembers.role })
        .from(projectMembers)
        .where(and(eq(projectMembers.projectId, projectId), eq(projectMembers.userId, principal.id)))
        .get()
    )?.role === 'admin')

// /v1/projects/:project/managed-services/:service/credentials
export const credentialsRoute = new Elysia()
  .use(guard)
  .use(projectScope)
  .get(
    '/credentials',
    async ({ params, principal, status }) => {
      if (!(await mayReveal(principal!, params.project))) return status(403, 'Only a project admin can read the credentials')
      const service = await loadService(params.service).catch(() => undefined)
      if (!service || service.projectId !== params.project || service.status === 'deleted') return status(404, 'Managed service not found')
      // The reveal is logged, never what was revealed.
      await record(principal, { projectId: service.projectId, resourceType: 'managed-service', resourceId: service.id, action: 'managed.credentials.reveal' })
      const credentials = credentialsOf(service)
      return { ...credentials, url: service.endpoint ? engines[service.engine as EngineName].url(credentials, service.endpoint) : null }
    },
    {
      params: t.Object({ project: t.String(), service: t.String() }),
      response: {
        200: t.Object({
          username: t.String(),
          password: t.String(),
          url: t.Nullable(t.String({ description: 'What a client connects with, once the service has an address' })),
        }),
        403: t.String(),
        404: t.String(),
      },
      detail: detail('Managed services', "Reveal a managed service's admin credentials"),
    },
  )
