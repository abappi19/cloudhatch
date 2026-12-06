import { Elysia, t } from 'elysia'
import { guard, isClusterAdmin } from '@cloudhatch/core/middlewares/guard'
import { record } from '@cloudhatch/feature-iam'
import { quotaResources } from '../../../../db/projects.schema'
import { projectScope } from '../../../../middlewares/project-scope.middleware'
import { setQuota } from '../../../../services/quotas.service'

export const quotaRoute = new Elysia()
  .use(guard)
  .use(projectScope('quota'))
  .put(
    '/:resource',
    async ({ principal, projectId, params, body, status }) => {
      if (!isClusterAdmin(principal)) return status(403, { message: 'Only a cluster admin can set quotas.' })
      await setQuota(projectId, params.resource, body.limit)
      await record(principal, {
        resourceType: 'project',
        resourceId: projectId,
        projectId,
        action: 'quota.set',
        message: `${params.resource} ${body.limit ?? 'none'}`,
      })
      return { resource: params.resource, limit: body.limit }
    },
    {
      params: t.Object({ project: t.String(), resource: t.UnionEnum(quotaResources) }),
      body: t.Object({ limit: t.Union([t.Integer({ minimum: 0 }), t.Null()]) }),
      detail: { summary: "Set a project's quota for one resource", description: 'null removes the limit.' },
    },
  )
