import { eq } from 'drizzle-orm'
import { db } from '@cloudhatch/db'
import type { NetworkUser } from '@cloudhatch/feature-vpcs'
import { loadBalancers, targetGroups } from '../db/load-balancers.schema'

/** A subnet is used by the load balancers in it, a VPC by its target groups (which the load balancers need). */
export const loadBalancerNetworkUser: NetworkUser = async (kind, id) => {
  if (kind === 'subnet') {
    const [lb] = await db.select({ id: loadBalancers.id }).from(loadBalancers).where(eq(loadBalancers.subnetId, id)).limit(1)
    return lb && `load balancer ${lb.id}`
  }
  if (kind !== 'vpc') return undefined
  const [group] = await db.select({ id: targetGroups.id }).from(targetGroups).where(eq(targetGroups.vpcId, id)).limit(1)
  return group && `target group ${group.id}`
}

/** Every load balancer's address, which the public range's pool skips. */
export const loadBalancerAddresses = async () => (await db.select({ address: loadBalancers.address }).from(loadBalancers)).map((lb) => lb.address)
