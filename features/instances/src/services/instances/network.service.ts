import { and, eq, isNotNull, ne, sql } from 'drizzle-orm'
import { db } from '@cloudhatch/db'
import { incusFor } from '@cloudhatch/feature-nodes'
import { type NetworkUser, getSubnet, publicAddressOf } from '@cloudhatch/feature-vpcs'
import { instances } from '../../db/instances.schema'
import { type Instance, findInstance } from './instances.service'

/** The instance still in subnet, VPC or security group `id`, for features/vpcs to refuse deleting it (`instance i-…`), or undefined. */
export const instanceInNetwork: NetworkUser = async (kind, id) => {
  if (kind === 'security-group') {
    const [user] = await db
      .select({ id: instances.id })
      .from(instances)
      .where(and(ne(instances.state, 'terminated'), sql`exists (select 1 from json_each(${instances.securityGroupIds}) where value = ${id})`))
      .limit(1)
    return user && `instance ${user.id}`
  }
  const live = await db
    .select({ id: instances.id, projectId: instances.projectId, subnetId: instances.subnetId })
    .from(instances)
    .where(and(isNotNull(instances.subnetId), ne(instances.state, 'terminated'), kind === 'subnet' ? eq(instances.subnetId, id) : undefined))
  for (const instance of live) {
    if (kind === 'subnet') return `instance ${instance.id}`
    const subnet = await getSubnet(instance.projectId, instance.subnetId!).catch(() => undefined)
    if (subnet?.vpcId === id) return `instance ${instance.id}`
  }
  return undefined
}

/** The instance's private IPv4, as Incus reports it on its first interface that has one, or null while it has none. */
export async function privateIp(instance: Pick<Instance, 'id' | 'projectId' | 'nodeId' | 'state'>) {
  if (!instance.nodeId || !['running', 'rebooting'].includes(instance.state)) return null
  const { network } = await incusFor(instance.projectId, instance.nodeId).instances.state(instance.id)
  return (
    Object.entries(network ?? {})
      .filter(([name]) => name !== 'lo')
      .flatMap(([, nic]) => nic.addresses)
      .find((a) => a.family === 'inet' && a.scope === 'global')?.address ?? null
  )
}

/** `privateIp` for the autoscaler's target groups: throws while the instance has no address. */
export async function resolveAddress(projectId: string, instanceId: string) {
  const instance = await findInstance(projectId, instanceId)
  const address = instance && (await privateIp(instance))
  if (!address) throw new Error(`Instance ${instanceId} has no IPv4 address yet`)
  return address
}

/**
 * The instance as the API shows it: its row without its user data (which often holds secrets; editors read
 * it at `/user-data`), with its private address read live from Incus (null when Incus can't be reached) and
 * its elastic IP. ponytail: a list reads each instance's state, one call each; batch
 * it if lists get long.
 */
export const describeInstance = async ({ userData: _, ...instance }: Instance) => ({
  ...instance,
  privateIp: await privateIp(instance).catch(() => null),
  publicIp: (await publicAddressOf(instance.projectId, instance.id)) ?? null,
})
