import { eq, inArray } from 'drizzle-orm'
import { db } from '@cloudhatch/db'
import { unseal } from '@cloudhatch/feature-iam'
import { networkName, remove, upsert } from '@cloudhatch/feature-vpcs'
import type { Incus, NetworkLoadBalancer } from '@cloudhatch/incus'
import type { Handlers } from '@cloudhatch/jobs'
import { loadBalancers, targetGroups } from '../../db/load-balancers.schema'
import { renderHaproxy } from '../../utils/haproxy.util'

/**
 * Writes the edge nodes' HAProxy config and certificates and reloads it without dropping connections.
 * The agent does this on each node with the `edge` role (agent protocol, features/nodes).
 */
export type ApplyHaproxy = (files: { config: string; certificates: Record<string, string> }) => Promise<void>

type Row = typeof loadBalancers.$inferSelect
const groupsOf = (lbs: Row[]) => {
  const ids = [...new Set(lbs.flatMap((lb) => lb.listeners.flatMap((l) => [l.targetGroupId, ...(l.rules ?? []).map((r) => r.targetGroupId)])))]
  return ids.length ? db.select().from(targetGroups).where(inArray(targetGroups.id, ids)) : Promise.resolve([])
}

/** An OVN load balancer: one backend per target, and each listener port sent to its group's backends. */
async function ovnBody(lb: Row): Promise<NetworkLoadBalancer> {
  const groups = await groupsOf([lb])
  const backends = groups.flatMap((g) => g.targets.map((t, i) => ({ name: `${g.id}-${i}`, target_address: t.address, target_port: String(t.port ?? g.port) })))
  return {
    listen_address: lb.address,
    description: lb.id,
    config: {},
    backends,
    ports: lb.listeners.map((l) => ({
      protocol: 'tcp',
      listen_port: String(l.port),
      target_backend: backends.filter((b) => b.name.startsWith(`${l.targetGroupId}-`)).map((b) => b.name),
    })),
  }
}

/**
 * The load balancer jobs. `ovn` ones are an Incus load balancer on the subnet's network. `haproxy` ones
 * rewrite the whole shared config from every HAProxy load balancer that isn't being deleted.
 * ponytail: two control-plane workers applying HAProxy at once could land an older config last; serialize
 * on one resource when a second worker exists.
 */
export const loadBalancerJobs = ({ incus, haproxy }: { incus: Incus; haproxy: ApplyHaproxy }): Handlers => {
  async function applyHaproxy() {
    const lbs = await db.select().from(loadBalancers).where(eq(loadBalancers.engine, 'haproxy'))
    const live = lbs.filter((lb) => lb.status !== 'deleting')
    const unsealed = live.map((lb) => ({ ...lb, certificates: Object.fromEntries(Object.entries(lb.certificates).map(([port, pem]) => [port, unseal(pem)])) }))
    await haproxy(renderHaproxy(unsealed, await groupsOf(live)))
  }
  return {
    async 'load-balancer.apply'(job) {
      const [lb] = await db.select().from(loadBalancers).where(eq(loadBalancers.id, job.resourceId))
      if (!lb || lb.status === 'deleting') return { done: true }
      if (lb.engine === 'ovn') await upsert(incus.networks.loadBalancers(networkName(lb.subnetId)), lb.address, await ovnBody(lb))
      else await applyHaproxy()
      await db.update(loadBalancers).set({ status: 'available' }).where(eq(loadBalancers.id, lb.id))
      return { done: true }
    },
    async 'load-balancer.delete'(job) {
      const [lb] = await db.select().from(loadBalancers).where(eq(loadBalancers.id, job.resourceId))
      if (!lb) return { done: true }
      if (lb.engine === 'ovn') await remove(incus.networks.loadBalancers(networkName(lb.subnetId)), lb.address)
      else await applyHaproxy()
      await db.delete(loadBalancers).where(eq(loadBalancers.id, lb.id))
      return { done: true }
    },
  }
}
