import { Elysia } from 'elysia'
import { networkUsers } from '@cloudhatch/feature-vpcs'
import { maintenanceRoute } from './routes/cluster/nodes/[node]/maintenance.route'
import { instancesRoute } from './routes'
import { instanceInNetwork } from './services/instances/network.service'

/** Instances under each project, and node maintenance, which moves them. */
export const instancesFeature = new Elysia({ name: 'feature-instances' }).use(instancesRoute).use(maintenanceRoute)

export { instances } from './db/instances.schema'
export { instanceJobs } from './services/jobs/instance-jobs.service'
export { instancesApi } from './services/instances/instances-api.service'
export { type InstanceState } from './db/instances.schema'
export { requestAction } from './services/instances/actions.service'
export { findInstance, listInstances } from './services/instances/instances.service'
export { launchInstance } from './services/instances/launch.service'
export { resolveAddress } from './services/instances/network.service'

// A subnet or VPC with instances in it can't be deleted.
networkUsers.push(instanceInNetwork)
export { nodeUsage, nodeUsageSources, type NodeLoad } from './services/node-usage.service'
export { instancesQuotaUsage, terminateProjectInstances } from './services/project-hooks.service'
export { moveBlockers, planEvacuation, type MoveBlocker } from './services/maintenance/plan.service'
