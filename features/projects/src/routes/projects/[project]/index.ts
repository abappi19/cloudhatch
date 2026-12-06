import { Elysia, t } from 'elysia'
import { Name } from '../../../consts/name.const'
import { guard, isClusterAdmin } from '@cloudhatch/core/middlewares/guard'
import { record } from '@cloudhatch/feature-iam'
import { enqueue } from '@cloudhatch/jobs'
import { projectScope } from '../../../middlewares/project-scope.middleware'
import { roleOn } from '../../../services/access.service'
import { deleteProject, getProject, renameProject } from '../../../services/projects.service'
import { membersRoutes } from './members'
import { quotasRoutes } from './quotas'
import { serviceAccountsRoutes } from './service-accounts'

export const projectRoutes = new Elysia({ prefix: '/:project' })
  .use(guard)
  .use(projectScope('project'))
  .get('', async ({ principal, projectId }) => ({ ...(await getProject(projectId))!, role: (await roleOn(principal, projectId)) ?? null }), {
    detail: { summary: 'Get a project', description: 'With your role on it (null for a cluster admin without one).' },
  })
  .patch(
    '',
    async ({ principal, projectId, body, status }) => {
      const project = await renameProject(projectId, body.name)
      if (project === 'taken') return status(409, { message: `This org already has a project called ${body.name}.` })
      await record(principal, { resourceType: 'project', resourceId: projectId, projectId, action: 'project.update', message: body.name })
      return project
    },
    { body: t.Object({ name: Name }), detail: { summary: 'Rename a project' } },
  )
  .delete(
    '',
    async ({ principal, projectId, status }) => {
      if (!isClusterAdmin(principal)) return status(403, { message: 'Only a cluster admin can delete projects.' })
      await deleteProject(projectId)
      const job = await enqueue({ kind: 'project.delete', resourceType: 'project', resourceId: projectId, projectId, actor: principal!.id })
      await record(principal, { resourceType: 'project', resourceId: projectId, projectId, action: 'project.delete', jobId: job.id })
      return status(202, { jobId: job.id })
    },
    {
      detail: {
        summary: 'Delete a project',
        description: 'It leaves every list and takes no new resources at once; a job then deletes its resources. Its name stays taken in its org.',
      },
    },
  )
  .use(membersRoutes)
  .use(serviceAccountsRoutes)
  .use(quotasRoutes)
