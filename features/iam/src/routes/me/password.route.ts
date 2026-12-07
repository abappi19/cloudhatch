import { Elysia, t } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { Password } from '../../consts/auth.const'
import { record } from '../../services/activity.service'
import { changePassword } from '../../services/password.service'

export const passwordRoute = new Elysia().use(guard).put(
  '/password',
  async ({ principal, body, status }) => {
    if (principal?.kind !== 'user') return status(403, { message: 'Sign in as a user.' })
    const keep = principal.via === 'session' ? principal.credentialId : undefined
    if (!(await changePassword(principal.id, body.currentPassword, body.newPassword, keep))) return status(400, { message: 'Your current password is wrong.' })
    await record(principal, { resourceType: 'user', resourceId: principal.id, action: 'user.password.change' })
    return { ok: true }
  },
  {
    body: t.Object({ currentPassword: t.String({ maxLength: 1024 }), newPassword: Password }),
    detail: { summary: 'Change your password', description: 'Your other sessions end; this one stays signed in.' },
  },
)
