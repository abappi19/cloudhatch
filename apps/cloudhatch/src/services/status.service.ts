import { existsSync } from 'node:fs'
import { incusState } from '@cloudhatch/installer/incus-install'
import { readNodeConfig } from './config.service'

/** Whether cloudhatch answers at `url`. */
export const reachable = (url: string) =>
  fetch(`${url}/health`, { signal: AbortSignal.timeout(3000) })
    .then((res) => res.ok)
    .catch(() => false)

/**
 * What `cloudhatch status` prints, and whether cloudhatch is up: on a joined node, whether its control plane
 * answers; otherwise whether the local control plane at `url` runs and is set up. Plus Incus either way.
 */
export async function status(url: string, nodeConfig: string) {
  const lines: string[] = []
  let up: boolean
  if (existsSync(nodeConfig)) {
    let config
    try {
      config = readNodeConfig(nodeConfig)
    } catch {
      return { up: false, lines: [`This machine is a node, but ${nodeConfig} can't be read: run it with sudo.`] }
    }
    up = await reachable(config.url)
    lines.push(`Node ${config.nodeId} of the control plane at ${config.url}: ${up ? 'reachable' : 'not reachable'}`)
  } else {
    up = await reachable(url)
    lines.push(`Control plane at ${url}: ${up ? 'running' : 'not running'}`)
    if (up) {
      const setup = (await (await fetch(`${url}/v1/setup`)).json()) as { done: boolean; clusterName: string | null }
      lines.push(setup.done ? `Cluster: ${setup.clusterName}` : 'Setup: waiting for the first-run setup in the console')
    }
  }
  const incus = await incusState()
  lines.push(`Incus: ${incus === 'ready' ? 'installed and set up' : incus === 'installed' ? 'installed, not set up' : 'not installed'}`)
  return { up, lines }
}
