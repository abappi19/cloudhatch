import { inProject } from '../queries/resource.query'
import type { CreateSecretValues } from '../schemas/secret.schema'
import { ok } from './api.service'

export const createSecret = (project: string, { description, ...v }: CreateSecretValues) =>
  ok(inProject(project).secrets.post({ ...v, ...(description && { description }) }))

/** A new value, which reads get from now on; the old ones stay as versions. */
export const addSecretVersion = (project: string, id: string, value: string) => ok(inProject(project).secrets({ secret: id }).versions.post({ value }))
