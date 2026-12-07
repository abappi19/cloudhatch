import { Elysia } from 'elysia'
import { loadBalancersRoutes } from './load-balancers'
import { targetGroupsRoutes } from './target-groups'

// Everything under /v1/projects/:project that this feature serves.
export const routes = new Elysia({ prefix: '/v1/projects/:project' }).use(loadBalancersRoutes).use(targetGroupsRoutes)
