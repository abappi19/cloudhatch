import { inProject } from '../queries/resource.query'
import type { Role } from '../consts/roles.const'
import { ok } from './api.service'

/** Adds a user to the project with a role, or changes the role they have. */
export const setMember = (project: string, user: string, role: Role) => ok(inProject(project).members({ user }).put({ role }))

export const removeMember = (project: string, user: string) => ok(inProject(project).members({ user }).delete())
