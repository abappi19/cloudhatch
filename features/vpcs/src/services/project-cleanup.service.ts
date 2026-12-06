import { and, eq, ne } from 'drizzle-orm'
import { db } from '@cloudhatch/db'
import { enqueue } from '@cloudhatch/jobs'
import { elasticIps } from '../db/elastic-ips.schema'
import { securityGroups } from '../db/security-groups.schema'
import { subnets, vpcs } from '../db/vpcs.schema'

/**
 * A deleted project's networking (`onProjectDelete`): queues the release of each elastic IP and the delete
 * of each security group, subnet and VPC. Each delete job waits for what still uses its resource (the
 * instances, the load balancers), so the order sorts itself out. Safe to run twice: the jobs are.
 */
export async function deleteProjectNetworks(projectId: string) {
  const queue = (kind: string, resourceType: string, ids: { id: string }[]) =>
    Promise.all(ids.map(({ id }) => enqueue({ kind, resourceType, resourceId: id, projectId, actor: 'system' })))
  await queue('elastic-ip.release', 'elastic-ip', await db.select({ id: elasticIps.id }).from(elasticIps).where(eq(elasticIps.projectId, projectId)))
  const groups = await db
    .update(securityGroups)
    .set({ status: 'deleting' })
    .where(and(eq(securityGroups.projectId, projectId), ne(securityGroups.status, 'deleting')))
    .returning({ id: securityGroups.id })
  await queue('security-group.delete', 'security-group', groups)
  const nets = await db
    .update(subnets)
    .set({ status: 'deleting' })
    .where(and(eq(subnets.projectId, projectId), ne(subnets.status, 'deleting')))
    .returning({ id: subnets.id })
  await queue('subnet.delete', 'subnet', nets)
  await queue('vpc.delete', 'vpc', await db.select({ id: vpcs.id }).from(vpcs).where(eq(vpcs.projectId, projectId)))
}
