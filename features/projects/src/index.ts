import { Elysia } from 'elysia'
import { routes } from './routes'

export const projects = new Elysia({ name: 'feature-projects' }).use(routes)

export { minRole, permissions } from './consts/permissions.const'
export { can, roleOn } from './services/access.service'
