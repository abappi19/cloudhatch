import { Elysia, t } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { record } from '../../services/activity.service'
import { disableTotp, startTotp } from '../../services/totp.service'
import { confirmRoute } from './confirm.route'

// The caller's TOTP: POST starts enrolment, POST /confirm turns it on with a code, DELETE turns it off.
export const totpRoutes = new Elysia({ prefix: '/totp' })
  .use(guard)
  .post(
    '',
    async ({ principal, status }) => {
      if (principal?.kind !== 'user') return status(403, { message: 'Sign in as a user.' })
      return (await startTotp(principal.id)) ?? status(409, { message: 'TOTP is already on. Turn it off first.' })
    },
    { detail: { summary: 'Start setting up TOTP', description: 'Returns the secret and an otpauth:// URI for an authenticator app.' } },
  )
  .delete(
    '',
    async ({ principal, body, status }) => {
      if (principal?.kind !== 'user' || !(await disableTotp(principal.id, body.code))) return status(400, { message: 'Wrong code, or TOTP is off.' })
      await record(principal, { resourceType: 'user', resourceId: principal.id, action: 'user.totp.disable' })
      return { ok: true }
    },
    { body: t.Object({ code: t.String({ maxLength: 6 }) }), detail: { summary: 'Turn TOTP off' } },
  )
  .use(confirmRoute)
