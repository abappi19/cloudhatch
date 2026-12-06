import { Elysia, t } from 'elysia'
import { Name } from '../../../consts/name.const'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { record } from '@cloudhatch/feature-iam'
import { can, roleOn } from '../../../services/access.service'
import { getProject, renameProject } from '../../../services/projects.service'
import { membersRoutes } from './members'

export const projectRoutes = new Elysia({ prefix: '/:project' })
  .use(guard)
  .get(
    '',
    async ({ principal, params, status }) => {
      const project = await getProject(params.project)
      if (!project) return status(404, { message: 'No such project.' })
      if (!(await can(principal, project.id, 'project.read'))) return status(403, { message: 'You have no role on this project.' })
      return { ...project, role: (await roleOn(principal, project.id)) ?? null }
    },
    { detail: { summary: 'Get a project', description: 'With your role on it (null for a cluster admin without one).' } },
  )
  .patch(
    '',
    async ({ principal, params, body, status }) => {
      if (!(await getProject(params.project))) return status(404, { message: 'No such project.' })
      if (!(await can(principal, params.project, 'project.update'))) return status(403, { message: 'Renaming a project needs the admin role.' })
      const project = await renameProject(params.project, body.name)
      if (project === 'taken') return status(409, { message: `This org already has a project called ${body.name}.` })
      await record(principal, { resourceType: 'project', resourceId: params.project, projectId: params.project, action: 'project.update', message: body.name })
      return project
    },
    { body: t.Object({ name: Name }), detail: { summary: 'Rename a project' } },
  )
  .use(membersRoutes)
