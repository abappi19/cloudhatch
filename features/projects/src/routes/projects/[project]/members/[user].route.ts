import { Elysia, t } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { record, roles } from '@cloudhatch/feature-iam'
import { can } from '../../../../services/access.service'
import { removeMember, setMember } from '../../../../services/members.service'
import { getProject } from '../../../../services/projects.service'

const params = t.Object({ project: t.String(), user: t.String() })

export const memberRoute = new Elysia()
  .use(guard)
  .put(
    '/:user',
    async ({ principal, params, body, status }) => {
      if (!(await getProject(params.project))) return status(404, { message: 'No such project.' })
      if (!(await can(principal, params.project, 'members.manage'))) return status(403, { message: 'Managing members needs the admin role.' })
      if (!(await setMember(params.project, params.user, body.role))) return status(404, { message: 'No such user.' })
      await record(principal, {
        resourceType: 'project',
        resourceId: params.project,
        projectId: params.project,
        action: 'members.set',
        message: `${params.user} ${body.role}`,
      })
      return { userId: params.user, role: body.role }
    },
    {
      params,
      body: t.Object({ role: t.UnionEnum(roles) }),
      detail: { summary: "Set a user's role on a project", description: 'Adds them, or changes the role they have.' },
    },
  )
  .delete(
    '/:user',
    async ({ principal, params, status }) => {
      if (!(await getProject(params.project))) return status(404, { message: 'No such project.' })
      if (!(await can(principal, params.project, 'members.manage'))) return status(403, { message: 'Managing members needs the admin role.' })
      if (!(await removeMember(params.project, params.user))) return status(404, { message: 'That user is not a member.' })
      await record(principal, {
        resourceType: 'project',
        resourceId: params.project,
        projectId: params.project,
        action: 'members.remove',
        message: params.user,
      })
      return { ok: true }
    },
    { params, detail: { summary: 'Remove a user from a project' } },
  )
