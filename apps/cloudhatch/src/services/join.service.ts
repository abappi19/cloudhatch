import { checkIncusVersion, incusInstallSteps, incusState, incusVersion, runSteps } from '@cloudhatch/installer/incus-install'
import { describePath, hostPath } from '@cloudhatch/installer/host-path'
import { machineFacts, preflight } from '@cloudhatch/installer/preflight'
import { qemuImgInstallSteps } from '@cloudhatch/installer/qemu-img-install'
import { wireguardInstallSteps } from '@cloudhatch/installer/wireguard-install'
import { newNodeKey } from '@cloudhatch/protocol/node-key'
import { caFingerprint, joinToken } from '@cloudhatch/protocol'
import { COMPONENTS, type ComponentId } from '../consts/components.const'
import type { NodeConfig } from './config.service'
import { systemCard } from '../utils/screens.util'
import { check, step, stop } from '../utils/tui.util'

const LOCAL = ['localhost', '127.0.0.1']

/**
 * Joins the cluster the token names: fetches the control plane's CA from its join listener and checks it
 * against the token's fingerprint before anything secret is sent, then trades the token's secret and this
 * node's certificate request for its ID, secret and certificate, over TLS that trusts only that CA. Plain
 * http is refused except on this machine.
 */
export async function joinCluster(token: string, name: string): Promise<NodeConfig> {
  const { url, fingerprint, secret } = joinToken.decode(token)
  const { protocol, hostname } = new URL(url)
  if (protocol !== 'https:' && !LOCAL.includes(hostname))
    throw new Error(`The join URL ${url} isn't https, so the secrets would cross the network in the clear.`)
  const ca = await (await fetch(`${url}/v1/pki/ca`, { tls: { rejectUnauthorized: false } })).text()
  if (caFingerprint(ca) !== fingerprint)
    throw new Error("The control plane's CA doesn't match the join token. Check the token, and that nothing sits in between.")
  const { key, csr } = await newNodeKey(name)
  const res = await fetch(`${url}/v1/nodes/join`, {
    method: 'POST',
    tls: { ca },
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ secret, name, csr }),
  })
  const answer = (await res.json()) as { nodeId: string; secret: string; certificate: string; agentUrl: string; message?: string }
  if (!res.ok) throw new Error(answer.message ?? `Joining failed: ${res.status}`)
  return { url: answer.agentUrl, nodeId: answer.nodeId, secret: answer.secret, key, certificate: answer.certificate, ca }
}

/** Prints the preflight checks. Returns whether every required one passed. */
export function printPreflight(facts = machineFacts()) {
  const checks = preflight(facts)
  systemCard(facts, checks)
  return checks.every((c) => c.ok || !c.required)
}

/**
 * Makes this machine ready to be a node: the checks, then Incus and wireguard-tools installed if they aren't. The control plane
 * sets Incus up as a cluster member later, through the agent, once the overlay has given the node its
 * address (plan, Decisions). Needs root. `forceNative` (the native path set) installs here even where the VM would be picked.
 */
export async function prepareNode(forceNative = false, facts = machineFacts()) {
  if (!printPreflight(facts)) throw stop('This machine can’t be a node yet.', 'Fix the checks marked ✗ above, then run this again.')
  const { os, host } = facts
  const path = hostPath(os, host)
  if ('vm' in path && !forceNative) throw new Error(`${describePath(os, path)}. Run cloudhatch without sudo to start that VM.`)
  // An Incus already here is used whatever installed it, when it's new enough; the distro's own package is checked the same way.
  if ((await incusState()) === 'missing') await step('Install Incus', () => runSteps(incusInstallSteps(os)), 'Install Incus yourself, then run this again.')
  checkIncusVersion(await incusVersion())
  await step('Install WireGuard tools', () => runSteps(wireguardInstallSteps(os)))
  await step('Install qemu-img', () => runSteps(qemuImgInstallSteps(os))) // converts imported VM disks
}

/** Runs each install and says on one line whether it worked; one that fails doesn't stop the rest. Returns how many failed. */
export async function runParts(parts: [name: string, install: () => Promise<unknown>][]) {
  let failed = 0
  for (const [name, install] of parts) {
    try {
      await install()
      check('ok', name)
    } catch (error) {
      failed++
      check('fail', `${name}: ${(error as Error).message}`)
    }
  }
  return failed
}

/**
 * Installs the node's components (Incus, WireGuard tools, qemu-img, then what `serve` would install: the object store, DNS,
 * the edge, metrics and logs) ahead of the first-run setup, with the same checked steps, so a node has them before it needs
 * them. `only` is one component's id. Needs root.
 */
export function installComponents(forceNative = false, facts = machineFacts(), only?: string) {
  const { os, host } = facts
  const path = hostPath(os, host)
  if ('vm' in path && !forceNative) throw new Error(`${describePath(os, path)}. Run cloudhatch without sudo to start that VM.`)
  const installs: Record<ComponentId, () => Promise<unknown>> = {
    incus: async () => {
      if ((await incusState()) === 'missing') await runSteps(incusInstallSteps(os))
      checkIncusVersion(await incusVersion())
    },
    wireguard: () => runSteps(wireguardInstallSteps(os)),
    'qemu-img': () => runSteps(qemuImgInstallSteps(os)),
    'object-store': async () => (await import('@cloudhatch/installer/object-store')).prepareObjectStore(),
    dns: async () => (await import('@cloudhatch/installer/powerdns-install')).preparePowerDns(),
    edge: async () => (await import('@cloudhatch/installer/haproxy-install')).prepareEdge(),
    metrics: async () => (await import('@cloudhatch/installer/victoria-install')).prepareVictoriaMetrics(),
    logs: async () => (await import('@cloudhatch/installer/victoria-install')).prepareVictoriaLogs(),
  }
  if (only && !(only in installs)) throw new Error(`There is no component ${only}. They are: ${COMPONENTS.map((c) => c.id).join(', ')}.`)
  return runParts(COMPONENTS.filter((c) => !only || c.id === only).map((c) => [c.name, installs[c.id]] as [string, () => Promise<unknown>]))
}
