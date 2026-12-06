import { Elysia, t } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { can } from '../../../../services/access.service'
import { listMembers } from '../../../../services/members.service'
import { getProject } from '../../../../services/projects.service'
import { memberRoute } from './[user].route'

export const membersRoutes = new Elysia({ prefix: '/members' })
  .use(guard)
  .get(
    '',
    async ({ principal, params, status }) => {
      if (!(await getProject(params.project))) return status(404, { message: 'No such project.' })
      if (!(await can(principal, params.project, 'members.list'))) return status(403, { message: 'You have no role on this project.' })
      return listMembers(params.project)
    },
    { params: t.Object({ project: t.String() }), detail: { summary: "List a project's members" } },
  )
  .use(memberRoute)
