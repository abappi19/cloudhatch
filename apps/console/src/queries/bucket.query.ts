import { ok } from '../services/api.service'
import { inProject } from './resource.query'

/** One level of a bucket's objects: those under `prefix`, and the folders below it. */
export const listObjects = (project: string, id: string, prefix: string) => ok(inProject(project).buckets({ bucket: id }).objects.get({ query: { prefix } }))

/** The access keys that can reach the bucket through the S3 endpoint, and how. */
export const listGrants = (project: string, id: string) => ok(inProject(project).buckets({ bucket: id }).grants.get())
