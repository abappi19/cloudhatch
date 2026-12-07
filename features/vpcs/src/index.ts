import { Elysia } from 'elysia'
import { count, eq } from 'drizzle-orm'
import { db } from '@cloudhatch/db'
import { registerProjectHooks } from '@cloudhatch/feature-projects'
import type { Incus } from '@cloudhatch/incus'
import type { Handlers } from '@cloudhatch/jobs'
import { elasticIps } from './db/elastic-ips.schema'
import { routes } from './routes'
import { elasticIpJobs } from './services/elastic-ips/elastic-ip-jobs.service'
import { securityGroupJobs } from './services/security-groups/security-group-jobs.service'
import { subnetJobs } from './services/vpcs/subnet-jobs.service'
import { vpcDeleteJob } from './services/vpcs/vpc-jobs.service'
import { deleteProjectNetworks } from './services/project-cleanup.service'
import './resources/vpc.resource'
import './resources/subnet.resource'
import './resources/security-group.resource'
import './resources/elastic-ip.resource'

registerProjectHooks({
  name: 'vpcs',
  onProjectDelete: deleteProjectNetworks,
  countUsage: async (projectId) => ({ publicIps: (await db.select({ n: count() }).from(elasticIps).where(eq(elasticIps.projectId, projectId)))[0]!.n }),
})

/** VPCs, subnets, security groups and elastic IPs, under /v1/projects/:project. */
export const vpcsFeature = new Elysia({ name: 'feature-vpcs' }).use(routes)

/** The feature's job handlers, run against the cluster's Incus. */
export const vpcJobs = (incus: Incus): Handlers => ({ ...vpcDeleteJob, ...subnetJobs(incus), ...securityGroupJobs(incus), ...elasticIpJobs(incus) })

export { nicDevice } from './services/nic.service'
export { ensureDefaultNetwork, networkReady } from './services/default-network.service'
export { disassociateFromInstance, publicAddressOf } from './services/elastic-ips/elastic-ip.service'
export { nextPublicAddress, publicAddressHolders } from './services/elastic-ips/public-pool.service'
export { getSubnet } from './services/vpcs/subnet.service'
export { getVpc } from './services/vpcs/vpc.service'
export { networkUsers, type NetworkUser } from './services/vpcs/users.service'
export { networkName, OVN_UPLINK } from './consts/network.const'
export { remove, upsert } from './services/incus.service'
export { Name } from './consts/schemas.const'
export { contains, formatIp, parseCidr, parseIp } from './utils/cidr.util'
export { createSecurityGroup, deleteSecurityGroup, listSecurityGroups, setRules } from './services/security-groups/security-group.service'
export type { SecurityGroupRule } from './types/security-group.type'
export { allocateElasticIp, associateElasticIp, disassociateElasticIp, listElasticIps, releaseElasticIp } from './services/elastic-ips/elastic-ip.service'
