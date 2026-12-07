import { Elysia } from 'elysia'
import { guard, isClusterAdmin } from '@cloudhatch/core/middlewares/guard'
import { record } from '@cloudhatch/feature-iam'
import { projectScope } from '../../../../middlewares/project-scope.middleware'
import { reconcileQuotas } from '../../../../services/reconcile.service'

export const reconcileRoute = new Elysia()
  .use(guard)
  .use(projectScope('quota'))
  .post(
    '/reconcile',
    async ({ principal, projectId, status }) => {
      if (!isClusterAdmin(principal)) return status(403, { message: 'Only a cluster admin can recount quotas.' })
      const quotas = await reconcileQuotas(projectId)
      await record(principal, { resourceType: 'project', resourceId: projectId, projectId, action: 'quota.reconcile' })
      return quotas
    },
    { detail: { summary: "Recount a project's quota use", description: "From each feature's count of the resources the project has now." } },
  )
