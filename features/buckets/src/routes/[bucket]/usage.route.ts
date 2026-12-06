import { Elysia, t } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { projectScope } from '@cloudhatch/feature-projects'
import { bucketUsage } from '../../services/usage.service'

export const usageRoute = new Elysia()
  .use(guard)
  .use(projectScope('bucket'))
  .get('/usage', ({ projectId, params }) => bucketUsage(projectId, params.bucket), {
    params: t.Object({ project: t.String(), bucket: t.String() }),
    detail: { summary: "Count a bucket's objects and their size" },
  })
