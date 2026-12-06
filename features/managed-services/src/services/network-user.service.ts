import { and, eq, ne } from 'drizzle-orm'
import { db } from '@cloudhatch/db'
import type { NetworkUser } from '@cloudhatch/feature-vpcs'
import { managedServices } from '../db/managed-services.schema'

/** A managed service still in the subnet. A VPC is covered by its subnets, which can't go while a service is in one. */
export const managedNetworkUser: NetworkUser = async (kind, id) => {
  if (kind !== 'subnet') return undefined
  const service = await db
    .select({ name: managedServices.name, engine: managedServices.engine })
    .from(managedServices)
    .where(and(eq(managedServices.subnetId, id), ne(managedServices.status, 'deleted')))
    .get()
  return service && `${service.engine} service ${service.name}`
}
