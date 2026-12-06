import { incusInitStep, incusInstallSteps, incusState, runSteps } from '@cloudhatch/installer/incus-install'
import { machineFacts, preflight, storageDriver } from '@cloudhatch/installer/preflight'
import { privateAddress } from '@cloudhatch/installer/utils/private-address'
import { wireguardInstallSteps } from '@cloudhatch/installer/wireguard-install'
import { joinToken } from '@cloudhatch/protocol'
import type { NodeConfig } from './config.service'

/** How this node's Incus joins the Incus cluster, as the control plane says: start it, or join with a token. */
export type IncusJoin = { bootstrap: true } | { token: string }

/** Trades a join token for this node's ID and secret at the control plane the token names, and how its Incus joins the cluster. */
export async function joinCluster(token: string, name: string): Promise<NodeConfig & { incus: IncusJoin }> {
  const { url, secret } = joinToken.decode(token)
  const res = await fetch(`${url}/v1/nodes/join`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ secret, name }) })
  const answer = (await res.json()) as { nodeId: string; secret: string; incus: IncusJoin; message?: string }
  if (!res.ok) throw new Error(answer.message ?? `Joining failed: ${res.status}`)
  return { url, nodeId: answer.nodeId, secret: answer.secret, incus: answer.incus }
}

/** Prints the preflight checks. Returns whether every required one passed. */
export function printPreflight() {
  const checks = preflight(machineFacts())
  for (const check of checks) console.log(`${check.ok ? '✓' : check.required ? '✗' : '!'} ${check.name}: ${check.detail}`)
  return checks.every((c) => c.ok || !c.required)
}

/**
 * Makes this machine ready to be a node: the checks, then Incus installed if it isn't, then, given how it
 * joins, Incus set up as a member of the cluster under the node's ID, on its private address. Needs root.
 */
export async function prepareNode(member?: { nodeId: string; incus: IncusJoin }) {
  if (!printPreflight()) throw new Error('This machine can’t be a node yet: fix the checks marked ✗ above.')
  const facts = machineFacts()
  const state = await incusState()
  if (state === 'missing') await runSteps(incusInstallSteps(facts.os))
  await runSteps(wireguardInstallSteps(facts.os))
  if (member && state !== 'ready') await runSteps([incusInitStep(storageDriver(facts), { name: member.nodeId, address: privateAddress(), ...member.incus })])
}
