import { Elysia } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { getUser } from '../../services/users.service'
import { passwordRoute } from './password.route'

export const meRoutes = new Elysia({ prefix: '/me' })
  .use(guard)
  .get('', async ({ principal }) => ({ principal, user: principal?.kind === 'user' ? await getUser(principal.id) : null }), {
    detail: { summary: 'Who is signed in' },
  })
  .use(passwordRoute)
