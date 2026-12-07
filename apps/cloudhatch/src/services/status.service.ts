import { existsSync } from 'node:fs'
import { incusState } from '@cloudhatch/installer/incus-install'
import { readNodeConfig } from './config.service'

/** The PowerDNS config serve writes when it sets DNS up. */
const POWERDNS_CONF = '/etc/powerdns/pdns.d/cloudhatch.conf'

/** Whether the PowerDNS serve set up runs, or undefined where serve hasn't set one up. */
const powerdnsState = () =>
  existsSync(POWERDNS_CONF) ? (Bun.spawnSync(['systemctl', 'is-active', '--quiet', 'pdns']).success ? 'running' : 'stopped') : undefined

/**
 * The first of `urls` cloudhatch answers at, if any. Only /health is asked, so the certificate of
 * https://localhost isn't checked: it names the public domain.
 */
export async function reachable(urls: string[]) {
  for (const url of urls) {
    const up = await fetch(`${url}/health`, { signal: AbortSignal.timeout(3000), tls: { rejectUnauthorized: false } })
      .then((res) => res.ok)
      .catch(() => false)
    if (up) return url
  }
  return undefined
}

/**
 * What `cloudhatch status` prints, and whether cloudhatch is up: on a joined node, whether its control plane
 * answers; otherwise whether the local control plane answers at one of `urls` and is set up. Plus Incus
 * either way.
 */
export async function status(urls: string[], nodeConfig: string, dns = powerdnsState) {
  const lines: string[] = []
  let up: boolean
  if (existsSync(nodeConfig)) {
    let config
    try {
      config = readNodeConfig(nodeConfig)
    } catch {
      return { up: false, lines: [`This machine is a node, but ${nodeConfig} can't be read: run it with sudo.`] }
    }
    // The agent listener asks for the node's certificate, which /health is answered with.
    up = await fetch(`${config.url.replace(/^ws/, 'http')}/v1/health`, {
      signal: AbortSignal.timeout(3000),
      tls: { ca: config.ca, cert: config.certificate, key: config.key },
    })
      .then((res) => res.ok)
      .catch(() => false)
    lines.push(`Node ${config.nodeId} of the control plane at ${config.url}: ${up ? 'reachable' : 'not reachable'}`)
  } else {
    const url = await reachable(urls)
    up = Boolean(url)
    lines.push(url ? `Control plane at ${url}: running` : `Control plane: not running (asked ${urls.join(', ')})`)
    if (url) {
      const setup = (await (await fetch(`${url}/v1/setup`, { tls: { rejectUnauthorized: false } })).json()) as { done: boolean; clusterName: string | null }
      lines.push(setup.done ? `Cluster: ${setup.clusterName}` : 'Setup: waiting for the first-run setup in the console')
    }
    // DNS is optional: say when the PowerDNS that serve set up isn't running.
    const state = dns()
    if (state) lines.push(`DNS: ${state === 'running' ? 'running' : 'not running, so the DNS service is off (journalctl -u pdns says why)'}`)
  }
  const incus = await incusState()
  lines.push(`Incus: ${incus === 'ready' ? 'installed and set up' : incus === 'installed' ? 'installed, not set up' : 'not installed'}`)
  return { up, lines }
}
