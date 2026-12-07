import { Elysia } from 'elysia'
import { routes } from './routes'

export const projects = new Elysia({ name: 'feature-projects' }).use(routes)

export { minRole, permissions } from './consts/permissions.const'
export { projectScope } from './middlewares/project-scope.middleware'
export { can, roleOn } from './services/access.service'
export { getProject } from './services/projects.service'
export { quotaResources, type QuotaResource } from './db/projects.schema'
export { checkQuota, releaseQuota } from './services/quotas.service'
export { projectJobs } from './services/jobs/project-delete.job'
export { registerProjectHooks, type ProjectHooks } from './services/project-hooks.service'
export { memberLeft } from './services/members.service'
