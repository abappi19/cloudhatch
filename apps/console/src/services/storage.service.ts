import { inProject } from '../queries/resource.query'
import type { CreateBucketValues } from '../schemas/create-bucket.schema'
import type { CreateVolumeValues } from '../schemas/create-volume.schema'
import { ok } from './api.service'

export const createVolume = (project: string, { instanceId, ...v }: CreateVolumeValues) =>
  ok(inProject(project).volumes.post({ ...v, ...(instanceId && { instanceId }) }))

export const createBucket = (project: string, { expireDays, ...v }: CreateBucketValues) =>
  ok(inProject(project).buckets.post({ ...v, expireDays: expireDays || null }))
