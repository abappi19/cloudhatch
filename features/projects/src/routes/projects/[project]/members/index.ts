import { Elysia, t } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { projectScope } from '../../../../middlewares/project-scope.middleware'
import { listMembers } from '../../../../services/members.service'
import { memberRoute } from './[user].route'

export const membersRoutes = new Elysia({ prefix: '/members' })
  .use(guard)
  .use(projectScope('members'))
  .get('', ({ projectId }) => listMembers(projectId), { params: t.Object({ project: t.String() }), detail: { summary: "List a project's members" } })
  .use(memberRoute)
