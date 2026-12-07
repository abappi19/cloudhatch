import { and, count, eq } from 'drizzle-orm'
import { status } from 'elysia'
import { db } from '@cloudhatch/db'
import { recordActivity } from '@cloudhatch/feature-activity'
import { nodes } from '@cloudhatch/db/schema/nodes.schema'
import { securityGroups } from '../../db/security-groups.schema'
import { subnets, vpcs } from '../../db/vpcs.schema'
import { checkCidr, formatCidr } from '../../utils/cidr.util'
import { firstUser } from './users.service'

export const listVpcs = (projectId: string) => db.select().from(vpcs).where(eq(vpcs.projectId, projectId))

export async function getVpc(projectId: string, id: string) {
  const [vpc] = await db
    .select()
    .from(vpcs)
    .where(and(eq(vpcs.projectId, projectId), eq(vpcs.id, id)))
  if (!vpc) throw status(404, 'VPC not found')
  return vpc
}

/**
 * The mode a new VPC gets: OVN once the cluster has more than one node, since a bridge reaches only its own.
 * ponytail: a VPC keeps its mode, so a lite VPC stays on its node after the cluster grows; move it with a
 * job that rebuilds its subnets as OVN networks when someone needs that.
 */
const mode = async () => ((await db.select({ n: count() }).from(nodes))[0]!.n > 1 ? 'ovn' : 'lite')

export async function createVpc(projectId: string, { name, cidrBlock }: { name: string; cidrBlock: string }, actor: string) {
  const block = checkCidr(cidrBlock)
  if (typeof block === 'string') throw status(400, block)
  const [taken] = await db
    .select()
    .from(vpcs)
    .where(and(eq(vpcs.projectId, projectId), eq(vpcs.name, name)))
  if (taken) throw status(409, `A VPC named ${name} exists already.`)
  const [vpc] = await db
    .insert(vpcs)
    .values({ projectId, name, cidrBlock: formatCidr(block), mode: await mode() })
    .returning()
  await recordActivity({ projectId, resourceType: 'vpc', resourceId: vpc!.id, action: 'vpc.create.done', actor })
  return vpc!
}

export async function deleteVpc(projectId: string, id: string, actor: string) {
  const vpc = await getVpc(projectId, id)
  const [inUse] = [
    ...(await db.select({ id: subnets.id }).from(subnets).where(eq(subnets.vpcId, id)).limit(1)),
    ...(await db.select({ id: securityGroups.id }).from(securityGroups).where(eq(securityGroups.vpcId, id)).limit(1)),
  ]
  if (inUse) throw status(409, `Delete the VPC's subnets and security groups first (${inUse.id} is left).`)
  const user = await firstUser('vpc', id)
  if (user) throw status(409, `The VPC is still used by ${user}.`)
  await db.delete(vpcs).where(eq(vpcs.id, id))
  await recordActivity({ projectId, resourceType: 'vpc', resourceId: vpc.id, action: 'vpc.delete.done', actor })
}
