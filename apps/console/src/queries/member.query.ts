import { ok } from '../services/api.service'
import { inProject } from './resource.query'

/** The project's members and their roles. */
export const listMembers = (project: string) => ok(inProject(project).members.get())
