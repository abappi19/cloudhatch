import { eq } from 'drizzle-orm'
import { db } from '@cloudhatch/db'
import type { Incus } from '@cloudhatch/incus'
import type { Handlers } from '@cloudhatch/jobs'
import { DNS_SUFFIX, OVN_UPLINK, networkName } from '../../consts/network.const'
import { subnets, vpcs } from '../../db/vpcs.schema'
import { gateway, parseCidr } from '../../utils/cidr.util'
import { remove, upsert } from '../incus.service'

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
      'ipv4.address': gateway(parseCidr(subnet.cidr)!),
      'ipv4.nat': String(subnet.nat),
      'ipv6.address': 'none',
      'dns.domain': `${vpc.name}.${DNS_SUFFIX}`,
      ...(vpc.mode === 'ovn' ? { network: OVN_UPLINK } : {}),
    }
    await upsert(incus.networks, name, { name, type: vpc.mode === 'ovn' ? 'ovn' : 'bridge', description: `${vpc.name}/${subnet.name} (${subnet.id})`, config })
    await db.update(subnets).set({ status: 'available' }).where(eq(subnets.id, subnet.id))
    return { done: true }
  },
  async 'subnet.delete'(job) {
    await remove(incus.networks, networkName(job.resourceId))
    await db.delete(subnets).where(eq(subnets.id, job.resourceId))
    return { done: true }
  },
})
