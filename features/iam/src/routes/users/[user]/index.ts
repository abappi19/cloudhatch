import { Elysia } from 'elysia'
import { guard, isClusterAdmin } from '@cloudhatch/core/middlewares/guard'
import { record } from '../../../services/activity.service'
import { deleteUser, getUser } from '../../../services/users.service'

import { userPasswordRoute } from './password.route'

export const userRoute = new Elysia()
  .use(guard)
  .get(
    '/:user',
    async ({ principal, params, status }) => {
      if (!isClusterAdmin(principal) && principal?.id !== params.user) return status(403, { message: 'You can only see your own user.' })
      return (await getUser(params.user)) ?? status(404, { message: 'No such user.' })
    },
    { detail: { summary: 'Get a user' } },
  )
  .delete(
    '/:user',
    async ({ principal, params, status }) => {
      if (!isClusterAdmin(principal)) return status(403, { message: 'Only a cluster admin can remove users.' })
      if (principal?.id === params.user) return status(409, { message: "You can't remove yourself." })
      if (!(await deleteUser(params.user))) return status(404, { message: 'No such user.' })
      await record(principal, { resourceType: 'user', resourceId: params.user, action: 'user.delete' })
      return { ok: true }
    },
    { detail: { summary: 'Remove a user', description: 'Also ends their sessions and deletes their tokens, access keys and project roles.' } },
  )
  .use(userPasswordRoute)
