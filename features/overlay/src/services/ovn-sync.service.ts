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
}
