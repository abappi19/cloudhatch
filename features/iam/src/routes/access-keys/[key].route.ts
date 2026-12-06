import { Elysia } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { record } from '../../services/activity.service'
import { deleteAccessKey } from '../../services/credentials.service'

export const accessKeyRoute = new Elysia().use(guard).delete(
  '/:key',
  async ({ principal, params, status }) => {
    if (principal?.kind !== 'user' || !(await deleteAccessKey(principal.id, params.key))) return status(404, { message: 'No such access key.' })
    await record(principal, { resourceType: 'access-key', resourceId: params.key, action: 'access-key.delete' })
    return { ok: true }
  },
  { detail: { summary: 'Delete an access key' } },
)
