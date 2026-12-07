import { eq } from 'drizzle-orm'
import { db } from '@cloudhatch/db'
import type { Incus } from '@cloudhatch/incus'
import type { Handlers } from '@cloudhatch/jobs'
import { securityGroups } from '../../db/security-groups.schema'
import { aclRules } from '../../utils/acl.util'
import { removeOrWait, upsert, WAIT_MS } from '../incus.service'

/**
 * The security group jobs: each group is the Incus network ACL named by its ID. Incus refuses to delete an
 * ACL a NIC still uses, so `security-group.delete` waits until the instances let go of it.
 */
export const securityGroupJobs = (incus: Incus): Handlers => ({
  async 'security-group.apply'(job) {
    const [group] = await db.select().from(securityGroups).where(eq(securityGroups.id, job.resourceId))
    if (!group) return { done: true }
    await upsert(incus.networkAcls, group.id, {
      name: group.id,
      description: group.name,
      ingress: aclRules(group.ingress, 'ingress'),
      egress: aclRules(group.egress, 'egress'),
    })
    await db.update(securityGroups).set({ status: 'available' }).where(eq(securityGroups.id, group.id))
    return { done: true }
  },
  async 'security-group.delete'(job) {
    if (!(await removeOrWait(incus.networkAcls, job.resourceId))) return { next: job.step, delayMs: WAIT_MS }
    await db.delete(securityGroups).where(eq(securityGroups.id, job.resourceId))
    return { done: true }
  },
})
