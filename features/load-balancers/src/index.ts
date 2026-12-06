import { Elysia } from 'elysia'
import { registerProjectHooks } from '@cloudhatch/feature-projects'
import { networkUsers, publicAddressHolders } from '@cloudhatch/feature-vpcs'
import { routes } from './routes'
import { loadBalancerAddresses, loadBalancerNetworkUser } from './services/network-user.service'
import { deleteProjectLoadBalancers } from './services/project-cleanup.service'
import './resources/load-balancer.resource'
import './resources/target-group.resource'

networkUsers.push(loadBalancerNetworkUser)
publicAddressHolders.push(loadBalancerAddresses)
registerProjectHooks({ name: 'load-balancers', onProjectDelete: deleteProjectLoadBalancers })

/** Load balancers and target groups, under /v1/projects/:project. */
export const loadBalancersFeature = new Elysia({ name: 'feature-load-balancers' }).use(routes)

export { applyEdgeConfig, edgeConfig, haproxyOnEdgeNodes } from './services/load-balancers/edge.service'
export { loadBalancerJobs, type ApplyHaproxy } from './services/load-balancers/load-balancer-jobs.service'
export { targetGroupsApi, type ResolveAddress } from './services/target-groups/registration.service'
export { setTargets } from './services/target-groups/target-group.service'
