import { eq } from 'drizzle-orm'
import { db } from '@cloudhatch/db'
import type { Incus } from '@cloudhatch/incus'
import type { Handlers } from '@cloudhatch/jobs'
import { DNS_SUFFIX, OVN_UPLINK, networkName } from '../../consts/network.const'
import { subnets, vpcs } from '../../db/vpcs.schema'
import { gateway, parseCidr } from '../../utils/cidr.util'
import { elasticIps } from '../../db/elastic-ips.schema'
import { removeOrWait, upsert, WAIT_MS } from '../incus.service'

/**
 * The subnet jobs. `subnet.create` makes the Incus network: a bridge in lite mode, an OVN network in OVN
 * mode. Incus runs its NAT, DHCP and DNS (instances resolve as `<instance>.<vpc>.internal`), and writes the
 * nftables rules for its ACLs and forwards.
 * ponytail: in a clustered Incus a bridge needs creating per member first (`target`); add that with the
 * agent's per-node calls, since lite mode is one node.
 */
export const subnetJobs = (incus: Incus): Handlers => ({
  async 'subnet.create'(job) {
    const [row] = await db.select().from(subnets).innerJoin(vpcs, eq(subnets.vpcId, vpcs.id)).where(eq(subnets.id, job.resourceId))
    if (!row) return { done: true }
    const { subnets: subnet, vpcs: vpc } = row
    const name = networkName(subnet.id)
    const config = {
      'ipv4.address': gateway(parseCidr(subnet.cidrBlock)!),
      'ipv4.nat': String(subnet.nat),
      'ipv6.address': 'none',
      'dns.domain': `${vpc.name}.${DNS_SUFFIX}`,
      ...(vpc.mode === 'ovn' ? { network: OVN_UPLINK } : {}),
    }
    await upsert(incus.networks, name, { name, type: vpc.mode === 'ovn' ? 'ovn' : 'bridge', description: `${vpc.name}/${subnet.name} (${subnet.id})`, config })
    await db.update(subnets).set({ status: 'available' }).where(eq(subnets.id, subnet.id))
    return { done: true }
  },
  // Waits while an elastic IP or an instance still uses the subnet, as when a whole project is deleted.
  async 'subnet.delete'(job) {
    const [eip] = await db.select({ id: elasticIps.id }).from(elasticIps).where(eq(elasticIps.subnetId, job.resourceId)).limit(1)
    if (eip || !(await removeOrWait(incus.networks, networkName(job.resourceId)))) return { next: job.step, delayMs: WAIT_MS }
    await db.delete(subnets).where(eq(subnets.id, job.resourceId))
    return { done: true }
  },
})
