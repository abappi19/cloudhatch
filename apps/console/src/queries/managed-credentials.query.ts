import { ok } from '../services/api.service'
import { inProject } from './resource.query'

/** The admin user, password and connection URL. Project admins only, and the API logs every read. */
export const getManagedCredentials = (project: string, id: string) => ok(inProject(project)['managed-services']({ service: id }).credentials.get())
