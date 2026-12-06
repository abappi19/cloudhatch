import { networkUsers } from '@cloudhatch/feature-vpcs'
import { instanceInNetwork } from './services/instances/network.service'
export { instances } from './db/instances.schema'
export { instancesRoute as instancesFeature } from './routes'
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
