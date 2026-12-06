import { Elysia, t } from 'elysia'
import { guard, isClusterAdmin } from '@cloudhatch/core/middlewares/guard'
import { Password } from '../../../consts/auth.const'
import { record } from '../../../services/activity.service'
import { setPassword } from '../../../services/password.service'

export const userPasswordRoute = new Elysia().use(guard).put(
  '/:user/password',
  async ({ principal, params, body, status }) => {
    if (!isClusterAdmin(principal)) return status(403, { message: "Only a cluster admin can reset another user's password." })
    if (!(await setPassword(params.user, body.password))) return status(404, { message: 'No such user.' })
    await record(principal, { resourceType: 'user', resourceId: params.user, action: 'user.password.reset' })
    return { ok: true }
  },
  { body: t.Object({ password: Password }), detail: { summary: "Reset a user's password", description: 'Ends all their sessions.' } },
)
