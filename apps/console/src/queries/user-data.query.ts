import { ok } from '../services/api.service'
import { inProject } from './resource.query'

/** An instance's cloud-init user data. Editors only: anyone else gets a 403, since it often holds secrets. */
export const getUserData = (project: string, id: string) => ok(inProject(project).instances({ id })['user-data'].get())
