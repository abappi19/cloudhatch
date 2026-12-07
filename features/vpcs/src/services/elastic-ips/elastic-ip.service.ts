import { and, eq } from 'drizzle-orm'
import { status } from 'elysia'
import { db } from '@cloudhatch/db'
import { recordActivity } from '@cloudhatch/feature-activity'
import { checkQuota, releaseQuota } from '@cloudhatch/feature-projects'
import { enqueue } from '@cloudhatch/jobs'
import { elasticIps } from '../../db/elastic-ips.schema'
import { contains, parseCidr, parseIp } from '../../utils/cidr.util'
import { getSubnet } from '../vpcs/subnet.service'
import { nextPublicAddress } from './public-pool.service'

export const listElasticIps = (projectId: string) => db.select().from(elasticIps).where(eq(elasticIps.projectId, projectId))

export async function getElasticIp(projectId: string, id: string) {
  const [eip] = await db
    .select()
    .from(elasticIps)
    .where(and(eq(elasticIps.projectId, projectId), eq(elasticIps.id, id)))
  if (!eip) throw status(404, 'Elastic IP not found')
  return eip
}

/**
 * Takes an address for the project: the one the caller names (one the node answers on, its own or one
 * routed to it), or the next free one in the cluster's public range when it has one.
 */
export async function allocateElasticIp(projectId: string, named: string | undefined, actor: string) {
  const address = named ?? (await nextPublicAddress())
  if (!address) throw status(400, 'Name the address: this cluster has no public range to take one from (CLOUDHATCH_OVN_PUBLIC_RANGE).')
  if (parseIp(address) === undefined) throw status(400, `${address} is not an IPv4 address.`)
  const [taken] = await db.select().from(elasticIps).where(eq(elasticIps.address, address))
  if (taken) throw status(409, `${address} is allocated already.`)
  if (!(await checkQuota(projectId, 'publicIps', 1))) throw status(403, "The project's quota of public IPs is used up.")
  const [eip] = await db
    .insert(elasticIps)
    .values({ projectId, address })
    .returning()
    .catch(async (error: unknown) => {
      await releaseQuota(projectId, 'publicIps', 1)
      throw error
    })
  await recordActivity({ projectId, resourceType: 'elastic-ip', resourceId: eip!.id, action: 'elastic-ip.allocate.done', actor })
  return eip!
}

export async function releaseElasticIp(projectId: string, id: string, actor: string) {
  const eip = await getElasticIp(projectId, id)
  if (eip.status !== 'allocated') throw status(409, 'Disassociate the elastic IP first.')
  await db.delete(elasticIps).where(eq(elasticIps.id, id))
  await releaseQuota(projectId, 'publicIps', 1)
  await recordActivity({ projectId, resourceType: 'elastic-ip', resourceId: id, action: 'elastic-ip.release.done', actor })
}

/** Points the address at `privateAddress` in the subnet (an instance's), through a job that adds the forward. */
export async function associateElasticIp(
  projectId: string,
  id: string,
  { subnetId, privateAddress, instanceId }: { subnetId: string; privateAddress: string; instanceId?: string },
  actor: string,
) {
  const eip = await getElasticIp(projectId, id)
  if (eip.status !== 'allocated') throw status(409, 'The elastic IP is associated already.')
  const subnet = await getSubnet(projectId, subnetId)
  const ip = parseIp(privateAddress)
  if (ip === undefined || !contains(parseCidr(subnet.cidrBlock)!, { base: ip, prefix: 32 }))
    throw status(400, `${privateAddress} is not an address in ${subnet.cidrBlock}.`)
  const [saved] = await db.update(elasticIps).set({ subnetId, privateAddress, instanceId, status: 'associating' }).where(eq(elasticIps.id, id)).returning()
  await enqueue({ kind: 'elastic-ip.associate', resourceType: 'elastic-ip', resourceId: id, projectId, actor })
  return saved!
}

export async function disassociateElasticIp(projectId: string, id: string, actor: string) {
  const eip = await getElasticIp(projectId, id)
  if (eip.status !== 'associated') throw status(409, 'The elastic IP is not associated.')
  const [saved] = await db.update(elasticIps).set({ status: 'disassociating' }).where(eq(elasticIps.id, id)).returning()
  await enqueue({ kind: 'elastic-ip.disassociate', resourceType: 'elastic-ip', resourceId: id, projectId, actor })
  return saved!
}

/** Disassociates every elastic IP forwarded to the instance, as when it is terminated. */
export async function disassociateFromInstance(instanceId: string) {
  const eips = await db
    .select()
    .from(elasticIps)
    .where(and(eq(elasticIps.instanceId, instanceId), eq(elasticIps.status, 'associated')))
  for (const eip of eips) await disassociateElasticIp(eip.projectId, eip.id, 'system')
}

/** The elastic IP forwarded to an instance, or undefined: the instance's public address. */
export async function publicAddressOf(projectId: string, instanceId: string) {
  const [eip] = await db
    .select({ address: elasticIps.address })
    .from(elasticIps)
    .where(and(eq(elasticIps.projectId, projectId), eq(elasticIps.instanceId, instanceId), eq(elasticIps.status, 'associated')))
  return eip?.address
}
