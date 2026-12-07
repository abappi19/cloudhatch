import { env } from '@cloudhatch/core/consts/env'
import { db } from '@cloudhatch/db'
import { nodes } from '@cloudhatch/db/schema/nodes.schema'
import { callAgent } from '@cloudhatch/feature-nodes'
import { OVN_UPLINK } from '@cloudhatch/feature-vpcs'
import { OVN_PATH } from '@cloudhatch/protocol/ovn'
import { uplinkConfig } from '../utils/uplink.util'

const failed = (what: string) => (error: Error) => console.error(`${what} failed: ${error.message}`)

/**
 * OVN mode, once the overlay has a second node: the control plane's node is OVN's central node, every node
 * a chassis tunnelling over its overlay address, and Incus is told where the northbound database is (through
 * the central node's agent, which passes /1.0 calls to Incus). Safe to repeat: each node installs only once.
 */
export async function syncOvn(members: { nodeId: string; address: string }[], call = callAgent) {
  if (members.length < 2) return
  const control = new Set((await db.select({ id: nodes.id, roles: nodes.roles }).from(nodes)).filter((n) => n.roles.includes('control')).map((n) => n.id))
  const central = members.find((m) => control.has(m.nodeId)) ?? members[0]!
  for (const node of [central, ...members.filter((m) => m !== central)]) {
    await call(node.nodeId, 'PUT', OVN_PATH, { central: node === central, encapIp: node.address, remote: central.address }).catch(
      failed(`Setting up OVN on node ${node.nodeId}`),
    )
  }
  await call(central.nodeId, 'PATCH', '/1.0', { config: { 'network.ovn.northbound_connection': `tcp:${central.address}:6641` } }).catch(
    failed("Setting Incus's OVN connection"),
  )
  await ensureUplink(central, members, call).catch(failed(`Making the ${OVN_UPLINK} network`))
}

/**
 * The UPLINK network every OVN network routes out through: an Incus bridge on each node, NATed to the
 * node's default route, with CLOUDHATCH_OVN_UPLINK's block split between DHCP and OVN's routers. Made once:
 * pending on each cluster member (`target`), then created across the cluster. With CLOUDHATCH_OVN_PUBLIC_RANGE,
 * the block the user routes to the cluster, it carries that block too (`ipv4.routes`), so elastic IPs and OVN
 * load balancers can listen there; set on an UPLINK made before the range was.
 */
async function ensureUplink(central: { nodeId: string }, members: { nodeId: string }[], call: typeof callAgent) {
  const config = uplinkConfig(env.CLOUDHATCH_OVN_UPLINK)
  if (!config) throw new Error(`CLOUDHATCH_OVN_UPLINK (${env.CLOUDHATCH_OVN_UPLINK}) is not a gateway address such as 10.254.254.1/24`)
  const routes = env.CLOUDHATCH_OVN_PUBLIC_RANGE ? { 'ipv4.routes': env.CLOUDHATCH_OVN_PUBLIC_RANGE } : {}
  if ((await call(central.nodeId, 'GET', `/1.0/networks/${OVN_UPLINK}`)).status === 200) {
    if (env.CLOUDHATCH_OVN_PUBLIC_RANGE) await call(central.nodeId, 'PATCH', `/1.0/networks/${OVN_UPLINK}`, { config: routes })
    return
  }
  for (const member of members) await call(member.nodeId, 'POST', `/1.0/networks?target=${member.nodeId}`, { name: OVN_UPLINK, type: 'bridge', config: {} })
  const made = await call(central.nodeId, 'POST', '/1.0/networks', { name: OVN_UPLINK, type: 'bridge', config: { ...config, ...routes } })
  if (made.status >= 300) throw new Error(JSON.stringify(made.body))
}
