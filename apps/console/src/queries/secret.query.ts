import { ok } from '../services/api.service'
import { inProject } from './resource.query'

/** A secret and when each version was made, never a value. */
export const getSecret = (project: string, id: string) => ok(inProject(project).secrets({ secret: id }).get())

/** The current value. Editors only, and the API logs every read. */
export const getSecretValue = (project: string, id: string) => ok(inProject(project).secrets({ secret: id }).value.get())
