import { and, eq } from 'drizzle-orm'
import { status } from 'elysia'
import { db } from '@cloudhatch/db'
import { enqueue } from '@cloudhatch/jobs'
import { elasticIps } from '../../db/elastic-ips.schema'
import { subnets } from '../../db/vpcs.schema'
import { checkCidr, contains, formatCidr, overlaps, parseCidr } from '../../utils/cidr.util'
import { firstUser } from './users.service'
import { getVpc } from './vpc.service'

/** A VPC's subnets; 404 when the project has no such VPC. */
export async function listSubnets(projectId: string, vpcId: string) {
  await getVpc(projectId, vpcId)
  return db
    .select()
    .from(subnets)
    .where(and(eq(subnets.projectId, projectId), eq(subnets.vpcId, vpcId)))
}

export async function getSubnet(projectId: string, id: string) {
  const [subnet] = await db
    .select()
    .from(subnets)
    .where(and(eq(subnets.projectId, projectId), eq(subnets.id, id)))
  if (!subnet) throw status(404, 'Subnet not found')
  return subnet
}

/**
 * Adds a subnet and queues the job that makes its Incus network. Its block must sit inside the VPC's and
 * overlap no other subnet in the cluster: in lite mode every bridge is routed on the same node.
 * ponytail: the overlap scan reads every subnet and isn't atomic with the insert; fine at hundreds of
 * subnets and one API process.
 */
export async function createSubnet(
  projectId: string,
  vpcId: string,
  { name, cidrBlock, nat = true }: { name: string; cidrBlock: string; nat?: boolean },
  actor: string,
) {
  const vpc = await getVpc(projectId, vpcId)
  const block = checkCidr(cidrBlock)
  if (typeof block === 'string') throw status(400, block)
  if (!contains(parseCidr(vpc.cidrBlock)!, block)) throw status(400, `${cidrBlock} is not inside the VPC's ${vpc.cidrBlock}.`)
  const all = await db.select().from(subnets)
  const clash = all.find((s) => overlaps(parseCidr(s.cidrBlock)!, block))
  if (clash)
    throw status(409, `${cidrBlock} overlaps subnet ${clash.id} (${clash.cidrBlock}) in VPC ${clash.vpcId}; subnets can't overlap across the cluster yet.`)
  if (all.some((s) => s.vpcId === vpcId && s.name === name)) throw status(409, `A subnet named ${name} exists in this VPC already.`)
  const [subnet] = await db
    .insert(subnets)
    .values({ projectId, vpcId, name, cidrBlock: formatCidr(block), nat })
    .returning()
  await enqueue({ kind: 'subnet.create', resourceType: 'subnet', resourceId: subnet!.id, projectId, actor })
  return subnet!
}

export async function deleteSubnet(projectId: string, id: string, actor: string) {
  const subnet = await getSubnet(projectId, id)
  const [eip] = await db.select().from(elasticIps).where(eq(elasticIps.subnetId, id)).limit(1)
  if (eip) throw status(409, `Disassociate elastic IP ${eip.address} from the subnet first.`)
  const user = await firstUser('subnet', id)
  if (user) throw status(409, `The subnet is still used by ${user}.`)
  await db.update(subnets).set({ status: 'deleting' }).where(eq(subnets.id, id))
  await enqueue({ kind: 'subnet.delete', resourceType: 'subnet', resourceId: subnet.id, projectId, actor })
  return { ...subnet, status: 'deleting' as const }
}
