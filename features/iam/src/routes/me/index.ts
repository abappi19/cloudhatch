import { Elysia } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { totpRequiredBy as adminTotpDeadline } from '../../middlewares/admin-mfa.middleware'
import { getUser } from '../../services/users.service'
import { passwordRoute } from './password.route'

export const meRoutes = new Elysia({ prefix: '/me' })
  .use(guard)
  .get(
    '',
    async ({ principal }) => {
      const user = principal?.kind === 'user' ? await getUser(principal.id) : undefined
      // For the console: a cluster admin without TOTP is sent to set it up, by this date at the latest.
      const totpRequiredBy = user?.admin && !user.totpEnabled ? adminTotpDeadline(user) : null
      return { principal, user: user ?? null, totpRequiredBy }
    },
    {
      detail: { summary: 'Who is signed in', description: 'With `totpRequiredBy` for a cluster admin who has yet to turn TOTP on.' },
    },
  )
  .use(passwordRoute)
