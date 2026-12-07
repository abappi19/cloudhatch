import { Elysia } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { record } from '../../services/activity.service'
import { deleteToken } from '../../services/credentials.service'

export const tokenRoute = new Elysia().use(guard).delete(
  '/:token',
  async ({ principal, params, status }) => {
    if (principal?.kind !== 'user' || !(await deleteToken(principal.id, params.token))) return status(404, { message: 'No such token.' })
    await record(principal, { resourceType: 'token', resourceId: params.token, action: 'token.delete' })
    return { ok: true }
  },
  { detail: { summary: 'Revoke an API token' } },
)
