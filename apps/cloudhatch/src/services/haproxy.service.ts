import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { CERT_FILE, isHaproxyFiles } from '@cloudhatch/protocol/haproxy'
import { HAPROXY_FILES } from '../consts/haproxy.const'

/** Runs a command and returns whether it exited 0, with what it printed. */
export type Run = (cmd: string[]) => { ok: boolean; output: string }

const exec: Run = (cmd) => {
  if (!Bun.which(cmd[0]!)) return { ok: false, output: `${cmd[0]} is not installed on this node.` }
  const proc = Bun.spawnSync(cmd, { stdout: 'pipe', stderr: 'pipe' })
  return { ok: proc.exitCode === 0, output: `${proc.stdout.toString()}${proc.stderr.toString()}`.trim() }
}

const read = (path: string) => {
  try {
    return readFileSync(path, 'utf8')
  } catch {
    return undefined
  }
}

/**
 * Replaces this edge node's HAProxy config and certificates, checks them with `haproxy -c`, then reloads
 * HAProxy (a hitless reload: the old workers finish their connections). When the check or the reload fails,
 * the files go back to the last good ones, which keep running. Without `reload` (CLOUDHATCH_HAPROXY_DIR)
 * it only writes the files. Returns the call's result.
 */
export function applyHaproxy(
  body: unknown,
  {
    config = HAPROXY_FILES.config,
    certDir = HAPROXY_FILES.certDir,
    reload = HAPROXY_FILES.reload,
    run = exec,
  }: { config?: string; certDir?: string; reload?: boolean; run?: Run } = {},
) {
  if (!isHaproxyFiles(body)) return { status: 400, body: { type: 'error', error: 'The body is not an HAProxy config and certificates.', error_code: 400 } }
  mkdirSync(certDir, { recursive: true, mode: 0o700 })
  mkdirSync(dirname(config), { recursive: true })
  const before = {
    config: read(config),
    certificates: Object.fromEntries(
      readdirSync(certDir)
        .filter((f) => CERT_FILE.test(f))
        .map((f) => [f, read(join(certDir, f))!]),
    ),
  }

  const write = (files: { config?: string; certificates: Record<string, string> }) => {
    for (const name of readdirSync(certDir)) if (CERT_FILE.test(name) && !(name in files.certificates)) rmSync(join(certDir, name))
    for (const [name, pem] of Object.entries(files.certificates)) writeFileSync(join(certDir, name), pem, { mode: 0o600 })
    if (files.config === undefined) rmSync(config, { force: true })
    else writeFileSync(config, files.config)
  }
  write(body)
  if (!reload) return { status: 200, body: { type: 'sync', status: 'Success', status_code: 200, metadata: null } }
  const check = run(['haproxy', '-c', '-f', config])
  const reloaded = check.ok ? run(['systemctl', 'reload', 'haproxy']) : check
  if (reloaded.ok) return { status: 200, body: { type: 'sync', status: 'Success', status_code: 200, metadata: null } }

  write(before)
  if (check.ok) run(['systemctl', 'reload', 'haproxy'])
  const step = check.ok ? 'reload' : 'check'
  return { status: 500, body: { type: 'error', error: `HAProxy's ${step} failed, so the last good config stays: ${reloaded.output}`, error_code: 500 } }
}
