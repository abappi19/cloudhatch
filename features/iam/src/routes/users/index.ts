import { Elysia, t } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { Password, Username } from '../../consts/auth.const'
import { record } from '../../services/activity.service'
import { createUser, listUsers } from '../../services/users.service'
import { isAdmin } from '../../utils/principal.util'
import { userRoute } from './[user].route'

export const usersRoutes = new Elysia({ prefix: '/users' })
  .use(guard)
  .get('', async ({ principal, status }) => (isAdmin(principal) ? listUsers() : status(403, { message: 'Only a cluster admin can list users.' })), {
    detail: { summary: 'List users' },
  })
  .post(
    '',
    async ({ principal, body, status }) => {
      if (!isAdmin(principal)) return status(403, { message: 'Only a cluster admin can add users.' })
      const user = await createUser(body)
      if (!user) return status(409, { message: `The username ${body.username} is taken.` })
      await record(principal, { resourceType: 'user', resourceId: user.id, action: 'user.create', message: user.username })
      return status(201, user)
    },
    { body: t.Object({ username: Username, password: Password, admin: t.Optional(t.Boolean()) }), detail: { summary: 'Add a user' } },
  )
  .use(userRoute)
