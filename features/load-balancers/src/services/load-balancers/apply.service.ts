import { enqueue } from '@cloudhatch/jobs'
import type { loadBalancers } from '../../db/load-balancers.schema'

/** Queues the job that brings the load balancer's engine in line with its row. */
export const applyLoadBalancer = (lb: typeof loadBalancers.$inferSelect, actor: string) =>
  enqueue({ kind: 'load-balancer.apply', resourceType: 'load-balancer', resourceId: lb.id, projectId: lb.projectId, actor })
