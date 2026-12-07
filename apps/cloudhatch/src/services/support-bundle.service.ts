import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { hostname, tmpdir } from 'node:os'
import { join } from 'node:path'
import { DB_PATH } from '@cloudhatch/db/path'

/** Runs a command and returns what it printed, or why it couldn't. Never throws: a bundle takes what it can get. */
export type Capture = (cmd: string[]) => Promise<string>

const capture: Capture = async (cmd) => {
  if (!Bun.which(cmd[0]!)) return `${cmd[0]} is not installed here.`
  const proc = Bun.spawn(cmd, { stdout: 'pipe', stderr: 'pipe' })
  const [out, err] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text()])
  return `$ ${cmd.join(' ')}\n${out}${err}${(await proc.exited) ? `\n(exit code ${proc.exitCode})` : ''}`
}

const HIDDEN = '[redacted]'
// Anything that looks like a secret: PEM private keys, sealed values (v1.<iv>.<tag>.<data>), bearer tokens,
// the value after a name with key, token, secret or password in it, and long base64 or hex strings (API
// keys, WireGuard keys, node secrets).
const SECRETS: [RegExp, string][] = [
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g, HIDDEN],
  [/\bv1\.[\w-]+\.[\w-]+\.[\w-]+/g, HIDDEN],
  [/\b(Bearer|Basic)\s+\S+/gi, `$1 ${HIDDEN}`],
  [/(["']?[\w.-]*(?:key|token|secret|passw(?:or)?d|credential)[\w.-]*["']?\s*[=:]\s*)("[^"\n]*"|'[^'\n]*'|[^\s,;}]+)/gi, `$1${HIDDEN}`],
  [/[A-Za-z0-9+/_-]{32,}={0,2}/g, HIDDEN],
]

/** The text with everything that looks like a secret replaced by `[redacted]`. */
export const redact = (text: string) => SECRETS.reduce((t, [pattern, by]) => t.replace(pattern, by), text)

/** The units whose journals go in: the service, the edge's HAProxy, the object store and DNS. */
const UNITS = ['cloudhatch', 'haproxy', 'cloudhatch-seaweedfs', 'pdns']

export type BundleInput = {
  version: string
  nodeConfig: string
  status: () => Promise<string>
  /** On the control plane: the cluster's health, with the last day's failed jobs. */
  clusterHealth?: () => Promise<unknown>
  run?: Capture
  lines?: number
}

/** Every file of the bundle by name, each already redacted. */
export async function collectBundle({ version, nodeConfig, status, clusterHealth, run = capture, lines = 500 }: BundleInput) {
  const files: Record<string, string> = {
    'version.txt': `cloudhatch ${version}\n${process.platform} ${process.arch}\n`,
    'node-config.json': existsSync(nodeConfig) ? readFileSync(nodeConfig, 'utf8') : 'This machine has not joined a control plane.\n',
    'status.txt': await status().catch((e: Error) => e.message),
  }
  if (clusterHealth) files['cluster-health.json'] = JSON.stringify(await clusterHealth().catch((e: Error) => e.message), null, 2)
  for (const unit of UNITS) files[`journal/${unit}.log`] = await run(['journalctl', '-u', unit, '-n', String(lines), '--no-pager'])
  files['incus.txt'] = (
    await Promise.all(
      [
        ['incus', 'info'],
        ['incus', 'cluster', 'list'],
        ['incus', 'network', 'list'],
      ].map(run),
    )
  ).join('\n\n')
  files['wireguard.txt'] = await run(['wg', 'show'])
  // OVN mode only; elsewhere it says ovn-nbctl is not installed.
  files['ovn.txt'] = (
    await Promise.all(
      [
        ['ovn-nbctl', 'show'],
        ['ovn-sbctl', 'show'],
      ].map(run),
    )
  ).join('\n\n')
  return Object.fromEntries(Object.entries(files).map(([name, text]) => [name, redact(text)]))
}

/** Writes the files into one .tar.gz at `out` (default: cloudhatch-support-<host>-<time>.tar.gz here) and returns its path. */
export async function writeBundle(
  files: Record<string, string>,
  out = `cloudhatch-support-${hostname()}-${new Date().toISOString().replaceAll(':', '')}.tar.gz`,
) {
  const dir = mkdtempSync(join(tmpdir(), 'cloudhatch-support-'))
  try {
    for (const [name, text] of Object.entries(files)) {
      const path = join(dir, 'cloudhatch-support', name)
      await Bun.write(path, text)
    }
    const tar = Bun.spawnSync(['tar', '-czf', out, '-C', dir, 'cloudhatch-support'], { stderr: 'pipe' })
    if (tar.exitCode !== 0) throw new Error(`tar failed: ${tar.stderr.toString()}`)
    return out
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

/**
 * The cluster's health, with the jobs that failed in the last day. As root on the control plane's machine it
 * is read straight from the database (features/operations), so no token is needed; elsewhere it is asked of
 * `/v1/cluster/health` at the first local URL that answers, with CLOUDHATCH_ADMIN_TOKEN when it is set.
 */
export async function clusterHealthReport(urls: string[], token?: string, local = process.getuid?.() === 0 && existsSync(DB_PATH)) {
  if (local) return (await import('@cloudhatch/feature-operations')).clusterHealth()
  for (const url of urls) {
    const res = await fetch(`${url}/v1/cluster/health`, {
      headers: token ? { authorization: `Bearer ${token}` } : {},
      tls: { rejectUnauthorized: false },
    }).catch(() => undefined)
    if (res)
      return res.ok
        ? await res.json()
        : `${url}/v1/cluster/health answered ${res.status}${token ? '' : '; set CLOUDHATCH_ADMIN_TOKEN, or run it as root on the control plane'}.`
  }
  return 'No local control plane answered /v1/cluster/health.'
}
