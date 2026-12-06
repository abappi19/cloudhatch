import { and, eq, ne } from 'drizzle-orm'
import { db } from '@cloudhatch/db'
import { enqueue } from '@cloudhatch/jobs'
import { loadBalancers, targetGroups } from '../db/load-balancers.schema'

/**
 * A deleted project's load balancers (`onProjectDelete`): queues each one's delete, and drops the target
 * groups, which nothing outside the database holds. The VPC's delete waits for both. Safe to run twice.
 */
export async function deleteProjectLoadBalancers(projectId: string) {
  const deleting = await db
    .update(loadBalancers)
    .set({ status: 'deleting' })
    .where(and(eq(loadBalancers.projectId, projectId), ne(loadBalancers.status, 'deleting')))
    .returning({ id: loadBalancers.id })
  for (const { id } of deleting) await enqueue({ kind: 'load-balancer.delete', resourceType: 'load-balancer', resourceId: id, projectId, actor: 'system' })
  await db.delete(targetGroups).where(eq(targetGroups.projectId, projectId))
}
