import { and, eq, isNotNull, ne } from 'drizzle-orm'
import { db } from '@cloudhatch/db'
import { incusFor } from '@cloudhatch/feature-nodes'
import { type NetworkUser, getSubnet } from '@cloudhatch/feature-vpcs'
import { instances } from '../../db/instances.schema'
import { findInstance } from './instances.service'

/** The instance still in subnet or VPC `id`, for features/vpcs to refuse deleting it (`instance i-…`), or undefined. */
export const instanceInNetwork: NetworkUser = async (kind, id) => {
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

/** The instance's private IPv4, as Incus reports it on its first interface that has one. Throws while it has none. */
export async function resolveAddress(projectId: string, instanceId: string) {
  const instance = await findInstance(projectId, instanceId)
  if (!instance?.nodeId) throw new Error(`Instance ${instanceId} isn't running on a node`)
  const { network } = await incusFor(projectId, instance.nodeId).instances.state(instance.id)
  const address = Object.entries(network ?? {})
    .filter(([name]) => name !== 'lo')
    .flatMap(([, nic]) => nic.addresses)
    .find((a) => a.family === 'inet' && a.scope === 'global')?.address
  if (!address) throw new Error(`Instance ${instanceId} has no IPv4 address yet`)
  return address
}
