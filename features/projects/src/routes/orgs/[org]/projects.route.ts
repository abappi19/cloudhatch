import { Elysia, t } from 'elysia'
import { Name } from '../../../consts/name.const'
import { guard, isClusterAdmin } from '@cloudhatch/core/middlewares/guard'
import { record } from '@cloudhatch/feature-iam'
import { getOrg } from '../../../services/orgs.service'
import { createProject, listProjects } from '../../../services/projects.service'

export const orgProjectsRoute = new Elysia()
  .use(guard)
  .get(
    '/projects',
    async ({ principal, params, status }) =>
      (await getOrg(principal, params.org)) ? listProjects(principal, params.org) : status(404, { message: 'No such org.' }),
    {
      params: t.Object({ org: t.String() }),
      detail: { summary: "List an org's projects", description: 'The ones you have a role in; every one for a cluster admin.' },
    },
  )
  .post(
    '/projects',
    async ({ principal, params, body, status }) => {
      if (!isClusterAdmin(principal)) return status(403, { message: 'Only a cluster admin can add projects.' })
      if (!(await getOrg(principal, params.org))) return status(404, { message: 'No such org.' })
      const project = await createProject(params.org, body.name)
      if (!project) return status(409, { message: `This org already has a project called ${body.name}.` })
      await record(principal, { resourceType: 'project', resourceId: project.id, projectId: project.id, action: 'project.create', message: project.name })
      return status(201, project)
    },
    { params: t.Object({ org: t.String() }), body: t.Object({ name: Name }), detail: { summary: 'Add a project' } },
  )
