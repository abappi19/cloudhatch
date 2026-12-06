import { Elysia, t } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { projectScope } from '@cloudhatch/feature-projects'
import { listGrants } from '../../../services/grants.service'
import { grantRoute } from './[key].route'

export const grantsRoutes = new Elysia({ prefix: '/grants' })
  .use(guard)
  .use(projectScope('bucket'))
  .get('/', ({ projectId, params }) => listGrants(projectId, params.bucket), {
    params: t.Object({ project: t.String(), bucket: t.String() }),
    detail: { summary: 'List the access keys that can reach a bucket' },
  })
  .use(grantRoute)
