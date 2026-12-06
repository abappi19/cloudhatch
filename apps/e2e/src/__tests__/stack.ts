import { Database } from 'bun:sqlite'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll } from 'vitest'
import { startFakeIncus } from '@cloudhatch/fake-incus'

const MAIN = new URL('../../../cloudhatch/src/main.ts', import.meta.url).pathname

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
 * with its Incus a @cloudhatch/fake-incus the test can look into. Stopped after the file's tests.
 */
export async function startStack() {
  const dir = mkdtempSync(join(tmpdir(), 'cloudhatch-e2e-'))
  const socket = join(dir, 'incus.sock')
  const incus = startFakeIncus(socket, { images: ['debian/12/cloud', 'ubuntu/24.04/cloud'] })
  const port = freePort()
  const db = join(dir, 'cloudhatch.db')
  const proc = Bun.spawn(['bun', MAIN, 'serve'], {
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
  afterAll(async () => {
    if (process.env.E2E_OUTPUT) console.log(`cloudhatch serve's output:\n${output}`)
    proc.kill()
    await proc.exited
    await incus.stop()
    rmSync(dir, { recursive: true, force: true })
  })
  const setupToken = await until(() => {
    if (proc.exitCode !== null) throw new Error(`cloudhatch serve exited with ${proc.exitCode}:\n${output}`)
    return output.match(/setup token:\s+(\S+)/)?.[1]
  }, 'the setup token in cloudhatch serve’s output')
  return { url: `http://localhost:${port}`, incus, db, setupToken, output: () => output }
}

export type Stack = Awaited<ReturnType<typeof startStack>>

/** Calls the API with `token` (a bearer token) or `cookie`; answers with the status and the parsed body. */
export async function call(stack: Stack, method: string, path: string, { body, token, cookie }: { body?: unknown; token?: string; cookie?: string } = {}) {
  const res = await fetch(stack.url + path, {
    method,
    headers: {
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(cookie ? { cookie, origin: stack.url } : {}), // a session's changes must come from the console's origin
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const text = await res.text()
  let parsed: unknown = text
  try {
    parsed = JSON.parse(text)
  } catch {}
  return { status: res.status, body: parsed as any, headers: res.headers } // oxlint-disable-line no-explicit-any
}

let projects = 0
/**
 * Runs the first-run setup (this machine: control and compute), waits for its node to be ready, and makes
 * an org and a project. `api` calls the API as the admin; `inProject` under the project's path.
 */
export async function signedIn(stack: Stack) {
  const admin = { username: 'admin', password: 'a-long-enough-password' }
  if (!(await call(stack, 'GET', '/v1/setup')).body.done)
    await call(stack, 'POST', '/v1/setup', { body: { token: stack.setupToken, admin, clusterName: 'e2e', roles: ['control', 'compute'] } })
  const cookie = (await call(stack, 'POST', '/v1/iam/sessions', { body: admin })).headers.get('set-cookie')!.split(';')[0]!
  const { token } = (await call(stack, 'POST', '/v1/iam/tokens', { cookie, body: { name: `e2e-${++projects}` } })).body as { token: string }
  const api = (method: string, path: string, body?: unknown) => call(stack, method, path, { token, body })
  await until(
    async () => (await api('GET', '/v1/nodes')).body.some?.((n: { status: string }) => n.status === 'ready'),
    'this machine’s node to be ready',
  ).catch(async (e: Error) => {
    throw new Error(`${e.message}. Nodes: ${JSON.stringify((await api('GET', '/v1/nodes')).body)}\ncloudhatch serve's output:\n${stack.output().slice(-3000)}`)
  })
  const org = (await api('POST', '/v1/orgs', { name: `org-${projects}` })).body as { id: string }
  const project = (await api('POST', `/v1/orgs/${org.id}/projects`, { name: 'web' })).body as { id: string }
  const inProject = (method: string, path: string, body?: unknown) => api(method, `/v1/projects/${project.id}${path}`, body)
  /** Polls GET `path` in the project until `done` holds for its body. */
  const waitFor = (path: string, done: (body: any) => boolean, what = path) =>
    // oxlint-disable-line no-explicit-any
    until(async () => {
      const { body } = await inProject('GET', path)
      return done(body) && body
    }, what)
  return { token, api, project, inProject, waitFor }
}

/** The quota use of a project, read from the database: a deleted project's quotas aren't served any more. */
export function quotaUse(stack: Stack, projectId: string) {
  const db = new Database(stack.db, { readonly: true })
  try {
    return Object.fromEntries(
      db
        .query<{ resource: string; used: number }, [string]>('SELECT resource, used FROM project_quotas WHERE project_id = ?')
        .all(projectId)
        .map((q) => [q.resource, q.used]),
    )
  } finally {
    db.close()
  }
}

/** Makes every waiting job due now, so a test needn't wait out a job's poll (auto-scaling ticks each minute). */
export function runJobsNow(stack: Stack) {
  const db = new Database(stack.db)
  db.run('PRAGMA busy_timeout = 5000') // the process is writing too
  try {
    db.query("UPDATE jobs SET run_at = ? WHERE status = 'queued'").run(Date.now())
  } finally {
    db.close()
  }
}
