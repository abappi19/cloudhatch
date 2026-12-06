import { ok } from '../services/api.service'
import { inProject } from './resource.query'

/** One level of a bucket's objects: those under `prefix`, and the folders below it. */
export const listObjects = (project: string, id: string, prefix: string) => ok(inProject(project).buckets({ bucket: id }).objects.get({ query: { prefix } }))
