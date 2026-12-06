import { Elysia, t } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { projectScope } from '@cloudhatch/feature-projects'
import { BucketSettings } from '../../consts/schemas.const'
import { deleteBucket, getBucket, updateBucket } from '../../services/buckets.service'
import { grantsRoutes } from './grants'
import { objectsRoute } from './objects.route'
import { presignRoute } from './presign.route'
import { usageRoute } from './usage.route'

export const bucketRoutes = new Elysia({ prefix: '/:bucket' })
  .use(guard)
  .use(projectScope('bucket'))
  .get('/', ({ projectId, params }) => getBucket(projectId, params.bucket), { detail: { summary: 'Get a bucket' } })
  .patch('/', async ({ projectId, params, body, principal, status }) => status(202, await updateBucket(projectId, params.bucket, body, principal!.id)), {
    body: t.Object(BucketSettings),
    detail: { summary: 'Make a bucket public or private, or change its CORS rules or object expiry' },
  })
  .delete('/', async ({ projectId, params, principal, status }) => status(202, await deleteBucket(projectId, params.bucket, principal!.id)), {
    detail: { summary: 'Delete an empty bucket' },
  })
  .use(usageRoute)
  .use(presignRoute)
  .use(objectsRoute)
  .use(grantsRoutes)
