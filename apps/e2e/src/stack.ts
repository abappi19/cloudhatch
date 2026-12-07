import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { startFakeIncus } from '@cloudhatch/fake-incus'

const MAIN = new URL('../../cloudhatch/src/main.ts', import.meta.url).pathname

/** A port nothing listens on now, and none this process handed out before. */
const handedOut = new Set<number>()
const freePort = (): number => {
  const server = Bun.serve({ port: 0, fetch: () => new Response() })
  const port = server.port!
  server.stop(true)
  if (handedOut.has(port)) return freePort()
  handedOut.add(port)
  return port
}

/** Polls `check` every 100 ms until it returns something truthy, for up to `ms`. */
export async function until<T>(check: () => Promise<T> | T, what: string, ms = 30_000) {
  for (const end = Date.now() + ms; Date.now() < end; await Bun.sleep(100)) {
    const value = await check()
    if (value) return value
  }
  throw new Error(`Timed out waiting for ${what}`)
}

/**
 * Starts `cloudhatch serve` (the real process: API, worker and this machine's agent) on a fresh database,
 * on `port`, with its Incus a @cloudhatch/fake-incus the caller can look into. `stop` ends it all.
 */
export async function launchStack(port = freePort()) {
  const dir = mkdtempSync(join(tmpdir(), 'cloudhatch-e2e-'))
  const socket = join(dir, 'incus.sock')
  const incus = startFakeIncus(socket, { images: ['debian/12/cloud', 'ubuntu/24.04/cloud'] })
  const db = join(dir, 'cloudhatch.db')
  const proc = Bun.spawn(process.env.CLOUDHATCH_BIN ? [process.env.CLOUDHATCH_BIN, 'serve'] : ['bun', MAIN, 'serve'], {
    env: {
      ...process.env,
      CLOUDHATCH_DB: db,
      CLOUDHATCH_PORT: String(port),
      CLOUDHATCH_HTTPS_PORT: String(freePort()),
      CLOUDHATCH_HTTP_PORT: String(freePort()),
      // Its own agent and join listeners: the defaults (9444, 9445) may be another cloudhatch's on this machine.
      CLOUDHATCH_AGENT_PORT: String(freePort()),
      CLOUDHATCH_JOIN_PORT: String(freePort()),
      CLOUDHATCH_INCUS_SOCKET: socket,
      CLOUDHATCH_BACKUP_DIR: join(dir, 'backups'),
      CLOUDHATCH_HAPROXY_DIR: join(dir, 'haproxy'), // the edge's config, which is /etc/cloudhatch as root
      CLOUDHATCH_OVERLAY: 'off', // one node needs no WireGuard overlay
    },
    stdout: 'pipe',
    stderr: 'pipe',
  })
  let output = ''
  const read = async (stream: ReadableStream<Uint8Array>) => {
    for await (const chunk of stream) output += new TextDecoder().decode(chunk)
  }
  read(proc.stdout).catch(() => {}) // ends with the process
  read(proc.stderr).catch(() => {})
  let stopping = false
  // A serve that dies mid-test leaves only ECONNREFUSED behind, so it says why itself.
  proc.exited.then((code) => !stopping && console.error(`cloudhatch serve exited with ${code} during the tests:\n${output}`))
  const stop = async () => {
    stopping = true
    if (process.env.E2E_OUTPUT) console.log(`cloudhatch serve's output:\n${output}`)
    proc.kill()
    await proc.exited
    await incus.stop()
    rmSync(dir, { recursive: true, force: true })
  }
  const setupToken = await until(() => {
    if (proc.exitCode !== null) throw new Error(`cloudhatch serve exited with ${proc.exitCode}:\n${output}`)
    return output.match(/setup token:\s+(\S+)/)?.[1]
  }, 'the setup token in cloudhatch serve’s output')
  return { url: `http://localhost:${port}`, incus, db, setupToken, output: () => output, stop }
}

/** `launchStack` and its first-run setup done: the admin `admin` with `password`, this machine as control and compute. */
export async function launchSetUpStack(port: number | undefined, password: string) {
  const stack = await launchStack(port)
  const res = await fetch(`${stack.url}/v1/setup`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ token: stack.setupToken, admin: { username: 'admin', password }, clusterName: 'live', roles: ['control', 'compute'] }),
  })
  if (!res.ok) {
    await stack.stop()
    throw new Error(`The setup failed: ${res.status} ${await res.text()}`)
  }
  return stack
}
