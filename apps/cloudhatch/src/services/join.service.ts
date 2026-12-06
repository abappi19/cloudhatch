import { incusInstallSteps, incusState, runSteps } from '@cloudhatch/installer/incus-install'
import { machineFacts, preflight } from '@cloudhatch/installer/preflight'
import { wireguardInstallSteps } from '@cloudhatch/installer/wireguard-install'
import { joinToken } from '@cloudhatch/protocol'
import type { NodeConfig } from './config.service'

/** Trades a join token for this node's ID and secret at the control plane the token names. */
export async function joinCluster(token: string, name: string): Promise<NodeConfig> {
  const { url, secret } = joinToken.decode(token)
  const res = await fetch(`${url}/v1/nodes/join`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ secret, name }) })
  const answer = (await res.json()) as { nodeId: string; secret: string; message?: string }
  if (!res.ok) throw new Error(answer.message ?? `Joining failed: ${res.status}`)
  return { url, nodeId: answer.nodeId, secret: answer.secret }
}

/** Prints the preflight checks. Returns whether every required one passed. */
export function printPreflight() {
  const checks = preflight(machineFacts())
  for (const check of checks) console.log(`${check.ok ? '✓' : check.required ? '✗' : '!'} ${check.name}: ${check.detail}`)
  return checks.every((c) => c.ok || !c.required)
}

/**
 * Makes this machine ready to be a node: the checks, then Incus installed if it isn't. The control plane
 * sets Incus up as a cluster member later, through the agent, once the overlay has given the node its
 * address (plan, Decisions). Needs root.
 */
export async function prepareNode() {
  if (!printPreflight()) throw new Error('This machine can’t be a node yet: fix the checks marked ✗ above.')
  if ((await incusState()) === 'missing') await runSteps(incusInstallSteps(machineFacts().os))
}
