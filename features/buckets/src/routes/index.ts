import { Elysia, t } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { projectScope } from '@cloudhatch/feature-projects'
import { BucketSettings } from '../consts/schemas.const'
import { createBucket, listBuckets } from '../services/buckets.service'
import { bucketRoutes } from './[bucket]'

export const bucketsRoutes = new Elysia({ prefix: '/v1/projects/:project/buckets', tags: ['Buckets'] })
  .use(guard)
  .use(projectScope('bucket'))
  .get('/', ({ projectId }) => listBuckets(projectId), { detail: { summary: 'List buckets' } })
  .post('/', async ({ projectId, body, principal, status }) => status(202, await createBucket(projectId, body, principal!.id)), {
    body: t.Object({
      name: t.String({ pattern: '^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$', description: 'Unique in the cluster: 3 to 63 lowercase letters, digits and dashes' }),
      ...BucketSettings,
    }),
    detail: { summary: 'Create a bucket' },
  })
  .use(bucketRoutes)
