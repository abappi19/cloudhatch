import { Elysia } from 'elysia'
import { orgsRoutes } from './orgs'
import { projectsRoutes } from './projects'

export const routes = new Elysia({ prefix: '/v1' }).use(orgsRoutes).use(projectsRoutes)
