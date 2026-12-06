import { Elysia } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { getUser } from '../services/users.service'

export const meRoute = new Elysia()
  .use(guard)
  .get('/me', async ({ principal }) => ({ principal, user: principal?.kind === 'user' ? await getUser(principal.id) : null }), {
    detail: { summary: 'Who is signed in' },
  })
