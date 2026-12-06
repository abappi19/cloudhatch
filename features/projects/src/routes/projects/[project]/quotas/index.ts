import { Elysia } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { projectScope } from '../../../../middlewares/project-scope.middleware'
import { listQuotas } from '../../../../services/quotas.service'
import { quotaRoute } from './[resource].route'
import { reconcileRoute } from './reconcile.route'

export const quotasRoutes = new Elysia({ prefix: '/quotas' })
  .use(guard)
  .use(projectScope('quota'))
  .get('', ({ projectId }) => listQuotas(projectId), {
    detail: { summary: "List a project's quotas", description: 'Each resource with its limit (null for none) and how much is in use.' },
  })
  .use(reconcileRoute)
  .use(quotaRoute)
