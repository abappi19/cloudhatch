import { eq } from 'drizzle-orm'
import { db } from '@cloudhatch/db'
import type { Handlers } from '@cloudhatch/jobs'
import { securityGroups } from '../../db/security-groups.schema'
import { subnets, vpcs } from '../../db/vpcs.schema'
import { WAIT_MS } from '../incus.service'
import { firstUser } from './users.service'

/**
 * `vpc.delete`, for deleting a whole project: waits until the VPC's subnets, security groups and whatever
 * other features placed in it are gone, then deletes the row. A VPC has nothing in Incus.
 */
export const vpcDeleteJob: Handlers = {
  async 'vpc.delete'(job) {
    const left =
      (await db.select({ id: subnets.id }).from(subnets).where(eq(subnets.vpcId, job.resourceId)).limit(1))[0] ??
      (await db.select({ id: securityGroups.id }).from(securityGroups).where(eq(securityGroups.vpcId, job.resourceId)).limit(1))[0] ??
      (await firstUser('vpc', job.resourceId))
    if (left) return { next: job.step, delayMs: WAIT_MS }
    await db.delete(vpcs).where(eq(vpcs.id, job.resourceId))
    return { done: true }
  },
}
