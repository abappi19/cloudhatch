import { Elysia } from 'elysia'
import { elasticIpsRoutes } from './elastic-ips'
import { securityGroupsRoutes } from './security-groups'
import { vpcsRoutes } from './vpcs'

// Everything under /v1/projects/:project that this feature serves.
export const routes = new Elysia({ prefix: '/v1/projects/:project' }).use(vpcsRoutes).use(securityGroupsRoutes).use(elasticIpsRoutes)
