import { Elysia } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { getServiceAccount } from '../services/service-accounts.service'
import { projectScope } from './project-scope.middleware'

/** For routes under `/v1/projects/:project/service-accounts/:account`: 404 unless the account is the project's. Handlers get `account` and `projectId`. */
export const serviceAccountScope = new Elysia({ name: 'service-account-scope' })
  .use(guard)
  .use(projectScope('service-account'))
  .resolve({ as: 'scoped' }, async ({ params, projectId, status }) => {
    const account = projectId && (await getServiceAccount(projectId, (params as { account?: string }).account ?? ''))
    return account ? { account, projectId } : status(404, { message: 'No such service account.' })
  })
