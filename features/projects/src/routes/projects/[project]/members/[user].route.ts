import { Elysia, t } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { record, roles } from '@cloudhatch/feature-iam'
import { projectScope } from '../../../../middlewares/project-scope.middleware'
import { removeMember, setMember } from '../../../../services/members.service'

const params = t.Object({ project: t.String(), user: t.String() })

export const memberRoute = new Elysia()
  .use(guard)
  .use(projectScope('members'))
  .put(
    '/:user',
    async ({ principal, projectId, params, body, status }) => {
      if (!(await setMember(projectId, params.user, body.role))) return status(404, { message: 'No such user.' })
      await record(principal, { resourceType: 'project', resourceId: projectId, projectId, action: 'members.set', message: `${params.user} ${body.role}` })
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
    async ({ principal, projectId, params, status }) => {
      if (!(await removeMember(projectId, params.user))) return status(404, { message: 'That user is not a member.' })
      await record(principal, { resourceType: 'project', resourceId: projectId, projectId, action: 'members.remove', message: params.user })
      return { ok: true }
    },
    { params, detail: { summary: 'Remove a user from a project' } },
  )
