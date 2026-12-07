import { Database } from 'bun:sqlite'
import { afterAll } from 'vitest'
import { launchStack, until } from '../stack'

export { until }

/** `launchStack`, stopped after the file's tests. */
export async function startStack() {
  const stack = await launchStack()
  afterAll(stack.stop)
  return stack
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
