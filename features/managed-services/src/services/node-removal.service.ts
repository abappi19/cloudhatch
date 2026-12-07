import { and, count, eq, ne } from 'drizzle-orm'
import { db } from '@cloudhatch/db'
import { managedServices } from '../db/managed-services.schema'

/** Why a node can't be removed yet: the managed services still placed on it. */
export async function managedOnNode(nodeId: string) {
  const [{ n }] = (await db
    .select({ n: count() })
    .from(managedServices)
    .where(and(eq(managedServices.nodeId, nodeId), ne(managedServices.status, 'deleted')))) as [{ n: number }]
  return n ? `${n} managed service${n === 1 ? '' : 's'} run on this node` : undefined
}
