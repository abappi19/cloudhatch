import { Elysia } from 'elysia'
import { networkUsers } from '@cloudhatch/feature-vpcs'
import { routes } from './routes'
import { loadBalancerNetworkUser } from './services/network-user.service'

networkUsers.push(loadBalancerNetworkUser)

/** Load balancers and target groups, under /v1/projects/:project. */
export const loadBalancersFeature = new Elysia({ name: 'feature-load-balancers' }).use(routes)

export { haproxyOnEdgeNodes } from './services/load-balancers/edge.service'
export { loadBalancerJobs, type ApplyHaproxy } from './services/load-balancers/load-balancer-jobs.service'
export { targetGroupsApi, type ResolveAddress } from './services/target-groups/registration.service'
export { setTargets } from './services/target-groups/target-group.service'
