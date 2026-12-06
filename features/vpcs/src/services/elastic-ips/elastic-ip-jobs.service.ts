import { eq } from 'drizzle-orm'
import { db } from '@cloudhatch/db'
import type { Incus } from '@cloudhatch/incus'
import type { Handlers } from '@cloudhatch/jobs'
import { releaseQuota } from '@cloudhatch/feature-projects'
import { networkName } from '../../consts/network.const'
import { elasticIps } from '../../db/elastic-ips.schema'
import { remove, upsert } from '../incus.service'

const unassociated = { subnetId: null, privateAddress: null, instanceId: null, status: 'allocated' as const }

/** The elastic IP jobs: an association is an Incus network forward of every port, keyed by the address. */
export const elasticIpJobs = (incus: Incus): Handlers => ({
  async 'elastic-ip.associate'(job) {
    const [eip] = await db.select().from(elasticIps).where(eq(elasticIps.id, job.resourceId))
    if (!eip?.subnetId || !eip.privateAddress) return { done: true }
    try {
      await upsert(incus.networks.forwards(networkName(eip.subnetId)), eip.address, {
        listen_address: eip.address,
        description: eip.id,
        config: { target_address: eip.privateAddress },
        ports: [],
      })
    } catch (error) {
      // On the last try, give the address back unassociated, so it can be associated again or released.
      if (job.attempts + 1 >= job.maxAttempts) await db.update(elasticIps).set(unassociated).where(eq(elasticIps.id, eip.id))
      throw error
    }
    await db.update(elasticIps).set({ status: 'associated' }).where(eq(elasticIps.id, eip.id))
    return { done: true }
  },
  async 'elastic-ip.disassociate'(job) {
    const [eip] = await db.select().from(elasticIps).where(eq(elasticIps.id, job.resourceId))
    if (!eip) return { done: true }
    try {
      if (eip.subnetId) await remove(incus.networks.forwards(networkName(eip.subnetId)), eip.address)
    } catch (error) {
      // On the last try, it is still associated, so it can be disassociated again.
      if (job.attempts + 1 >= job.maxAttempts) await db.update(elasticIps).set({ status: 'associated' }).where(eq(elasticIps.id, eip.id))
      throw error
    }
    await db.update(elasticIps).set(unassociated).where(eq(elasticIps.id, eip.id))
    return { done: true }
  },
  // Disassociates if needed and gives the address back, in one job: what deleting a project does.
  async 'elastic-ip.release'(job) {
    const [eip] = await db.select().from(elasticIps).where(eq(elasticIps.id, job.resourceId))
    if (!eip) return { done: true }
    if (eip.subnetId) await remove(incus.networks.forwards(networkName(eip.subnetId)), eip.address)
    await db.delete(elasticIps).where(eq(elasticIps.id, eip.id))
    await releaseQuota(eip.projectId, 'publicIps', 1)
    return { done: true }
  },
})
