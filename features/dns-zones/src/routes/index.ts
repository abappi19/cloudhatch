import { Elysia } from 'elysia'
import { zonesRoutes } from './dns-zones'

// Everything under /v1/projects/:project that this feature serves.
export const routes = new Elysia({ prefix: '/v1/projects/:project' }).use(zonesRoutes)
