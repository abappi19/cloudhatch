import { Elysia } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { can } from '../services/access.service'
import { getProject } from '../services/projects.service'

/**
 * For routes under `/v1/projects/:project`: 404 when the project doesn't exist or is deleted, then 403
 * unless the caller may do `<area>.read` (GET and HEAD) or `<area>.change` (anything else), as the
 * permission table says. Handlers get `projectId`.
 *
 * `new Elysia({ prefix: '/v1/projects/:project/volumes' }).use(projectScope('volume')).get(…)`
 */
export const projectScope = (area: string) =>
  new Elysia({ name: 'project-scope', seed: area }).use(guard).resolve({ as: 'scoped' }, async ({ params, principal, request, status }) => {
    const projectId = (params as { project?: string }).project ?? ''
    if (!(await getProject(projectId))) return status(404, { message: 'No such project.' })
    const verb = request.method === 'GET' || request.method === 'HEAD' ? 'read' : 'change'
    if (!(await can(principal ?? null, projectId, `${area}.${verb}`)))
      return status(403, { message: `Your role on this project doesn't allow ${area}.${verb}.` })
    return { projectId }
  })
