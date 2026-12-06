import { Elysia } from 'elysia'
import { removalChecks } from '@cloudhatch/feature-nodes'
import { disassociateFromInstance, networkUsers } from '@cloudhatch/feature-vpcs'
import { maintenanceRoute } from './routes/cluster/nodes/[node]/maintenance.route'
import { instancesRoute } from './routes'
import { instancesOnNode } from './services/instances/instances.service'
import { instanceInNetwork } from './services/instances/network.service'
import { terminationHooks } from './services/instances/quota.service'
import './resources/instance.resource'

/** Instances under each project, and node maintenance, which moves them. */
export const instancesFeature = new Elysia({ name: 'feature-instances' }).use(instancesRoute).use(maintenanceRoute)

export { instances } from './db/instances.schema'
export { instanceJobs } from './services/jobs/instance-jobs.service'
export { instancesApi } from './services/instances/instances-api.service'
export { type InstanceState } from './db/instances.schema'
export { requestAction, requestResize } from './services/instances/actions.service'
export { findInstance, listInstances } from './services/instances/instances.service'
export { launchInstance } from './services/instances/launch.service'
export { resolveAddress } from './services/instances/network.service'

// A subnet or VPC with instances in it can't be deleted.
networkUsers.push(instanceInNetwork)
// A node with instances on it can't be removed.
removalChecks.push(instancesOnNode)
// A terminated instance's elastic IPs go back to allocated.
terminationHooks.push(disassociateFromInstance)
export { terminationHooks }
export { nodeUsage, nodeUsageSources, type NodeLoad } from './services/node-usage.service'
export { instancesQuotaUsage, terminateProjectInstances } from './services/project-hooks.service'
export { moveBlockers, planEvacuation, type MoveBlocker } from './services/maintenance/plan.service'
