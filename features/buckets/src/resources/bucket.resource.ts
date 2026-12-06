import { z } from 'zod'
import { registerResource } from '@cloudhatch/resources'
import { createBucket, deleteBucket, getBucket, updateBucket } from '../services/buckets.service'
import { found, plain } from './resource.util'

const input = z.object({
  name: z
    .string()
    .regex(/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/)
    .describe('Unique in the cluster: 3 to 63 lowercase letters, digits and dashes'),
  public: z.boolean().default(false).describe('Anyone may read its objects (not list them)'),
  cors: z
    .array(
      z.object({
        allowedOrigins: z.array(z.string()).min(1).describe('Origins such as https://example.com, or *'),
        allowedMethods: z.array(z.enum(['GET', 'PUT', 'POST', 'DELETE', 'HEAD'])).min(1),
        allowedHeaders: z.array(z.string()).optional(),
        maxAgeSeconds: z.number().int().min(0).optional(),
      }),
    )
    .max(100)
    .default([])
    .describe('CORS rules for browsers calling the S3 endpoint'),
  expireDays: z.number().int().min(1).max(36500).nullable().default(null).describe('Delete objects this many days after they were written'),
})

registerResource({
  type: 'cloudhatch::storage::bucket',
  description: 'An S3 bucket',
  input,
  outputs: { id: 'The bucket id', name: 'The bucket name, for the S3 endpoint' },
  replaceOn: ['name'],
  create: async (ctx, value) => {
    const bucket = await plain(createBucket(ctx.projectId, value, ctx.actor))
    return { id: bucket.id, attributes: { name: bucket.name } }
  },
  read: async (ctx, id) => {
    const b = await found(getBucket(ctx.projectId, id))
    return (
      b && {
        input: { name: b.name, public: b.public, cors: b.cors as z.infer<typeof input>['cors'], expireDays: b.expireDays },
        attributes: { name: b.name },
        ready: b.status === 'available',
        failed: b.status === 'error' ? 'The bucket failed' : undefined,
      }
    )
  },
  update: async (ctx, id, { name: _, ...settings }) => {
    await plain(updateBucket(ctx.projectId, id, settings, ctx.actor))
  },
  delete: async (ctx, id) => {
    await plain(deleteBucket(ctx.projectId, id, ctx.actor))
  },
})
