import { Elysia, t } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { record } from '../../services/activity.service'
import { confirmTotp } from '../../services/totp.service'

export const confirmRoute = new Elysia().use(guard).post(
  '/confirm',
  async ({ principal, body, status }) => {
    if (principal?.kind !== 'user' || !(await confirmTotp(principal.id, body.code)))
      return status(400, { message: 'Wrong code, or TOTP setup was not started.' })
    await record(principal, { resourceType: 'user', resourceId: principal.id, action: 'user.totp.enable' })
    return { ok: true }
  },
  {
    body: t.Object({ code: t.String({ maxLength: 6 }) }),
    detail: { summary: 'Turn TOTP on', description: 'With a code from the app, to show it was set up.' },
  },
)
