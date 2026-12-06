import type { Activity, Instance, Me, Resource } from '../types/resource.type'
import { activityRow, instanceTypes, mockId, projects, seed, seedActivity, seedCluster } from './data.mock'

// The mock layer: a fetch that answers the console's API calls in memory. It is on only with
// VITE_MOCK=1 (src/services/api.service.ts), so screens never know. The data lives until the page
// reloads. Open the console with ?fresh to start before setup, signed out.
const fresh = new URLSearchParams(location.search).has('fresh')
const state = {
  setupDone: !fresh,
  me: fresh ? null : ({ id: 'u-admin', username: 'admin', admin: true } as Me | null),
  cluster: seedCluster(),
  projects: new Map(projects.map((p, i) => [p.id, i === 0 ? seed() : emptyLike(seed())])),
  activity: new Map<string, Activity[]>(),
}
for (const [id, data] of state.projects) state.activity.set(id, id === projects[0]!.id ? seedActivity(data.instances!) : [])

function emptyLike(collections: Record<string, Resource[]>) {
  return Object.fromEntries(Object.keys(collections).map((k) => [k, [] as Resource[]]))
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
const fail = (status: number, message: string) => json({ message }, status)

// The instance actions and the status each passes through before it settles.
const ACTIONS: Record<string, [Instance['status'], Instance['status']]> = {
  start: ['starting', 'running'],
  stop: ['stopping', 'stopped'],
  reboot: ['rebooting', 'running'],
}

function settle(row: Resource, status: string) {
  setTimeout(() => (row.status = status), 1500)
}

async function answer(method: string, path: string, search: string, body: Record<string, unknown>): Promise<Response> {
  if (path === '/v1/setup' && method === 'GET') return json({ needed: !state.setupDone })
  if (path === '/v1/setup' && method === 'POST') {
    if (state.setupDone) return fail(409, 'Setup is already done.')
    if (body.token !== 'setup-token') return fail(403, 'That setup token is wrong. Copy it again from the install output.')
    state.setupDone = true
    state.me = { id: 'u-admin', username: String(body.username), admin: true }
    return json({ ok: true })
  }
  if (path === '/v1/me') return state.me ? json(state.me) : fail(401, 'Sign in first.')
  if (path === '/v1/auth/sign-in') {
    if (body.password !== 'password') return fail(401, 'The username or password is wrong.')
    if (!body.totp) return json({ totpRequired: true }, 401)
    if (body.totp !== '123456') return fail(401, 'That code is wrong or has expired.')
    state.me = { id: 'u-admin', username: String(body.username), admin: true }
    return json(state.me)
  }
  if (path === '/v1/auth/sign-out') return ((state.me = null), json({ ok: true }))
  if (!state.me) return fail(401, 'Sign in first.')
  if (path === '/v1/projects') return json(projects)
  if (path === '/v1/instance-types') return json(instanceTypes)

  const cluster = path.match(/^\/v1\/(users|roles|access-keys)(?:\/([^/]+))?$/)
  if (cluster) return collection(method, state.cluster[cluster[1]!]!, cluster[2], body, cluster[1]!)

  const m = path.match(/^\/v1\/projects\/([^/]+)\/([^/]+)(?:\/([^/]+))?(?:\/([^/]+))?$/)
  const data = m && state.projects.get(m[1]!)
  if (!m || !data) return fail(404, `No route for ${method} ${path} in the mock layer.`)
  const [, project, kind, id, action] = m as unknown as [string, string, string, string?, string?]
  const activity = state.activity.get(project)!
  if (kind === 'activity') {
    const resourceId = new URLSearchParams(search).get('resourceId')
    return json({ items: resourceId ? activity.filter((a) => a.resourceId === resourceId) : activity, next: null })
  }
  const rows = data[kind]
  if (!rows) return fail(404, `No route for ${method} ${path} in the mock layer.`)
  const row = id ? rows.find((x) => x.id === id || x.name === id) : undefined
  if (id && !row) return fail(404, `No ${kind} has the ID ${id}.`)

  if (row && action === 'metrics') return json(metrics())
  if (row && kind === 'instances' && action && method === 'POST') {
    const step = ACTIONS[action]
    if (!step) return fail(404, `Unknown action ${action}.`)
    row.status = step[0]
    settle(row, step[1])
    activity.unshift(activityRow('instance', row.id, `instance.${action}.done`, state.me.username, `${action} ${row.name}`))
    return json(row, 202)
  }
  if (kind === 'instances' && method === 'POST' && !id) {
    const type = instanceTypes.find((t) => t.name === body.type)
    const created = {
      id: mockId('i'),
      createdAt: new Date().toISOString(),
      status: 'pending',
      securityGroups: ['default'],
      privateIp: null,
      publicIp: null,
      node: null,
      volumes: [],
      ...body,
      diskGb: Number(body.diskGb ?? type?.diskGb ?? 10),
    } as unknown as Instance
    rows.unshift(created)
    settle(created, 'running')
    activity.unshift(activityRow('instance', created.id, 'instance.create.done', state.me.username, `Launched ${created.name}`))
    return json(created, 201)
  }
  if (kind === 'instances' && row && method === 'DELETE') {
    row.status = 'terminating'
    setTimeout(() => rows.splice(rows.indexOf(row), 1), 1500)
    return json(row, 202)
  }
  return collection(method, rows, id, body, kind)
}

// Plain list, get, create and delete for every other collection.
function collection(method: string, rows: Resource[], id: string | undefined, body: Record<string, unknown>, kind: string) {
  const row = id ? rows.find((x) => x.id === id || x.name === id) : undefined
  if (id && !row) return fail(404, `No ${kind} has the ID ${id}.`)
  if (method === 'GET') return json(row ?? rows)
  if (method === 'DELETE' && row) return (rows.splice(rows.indexOf(row), 1), json({ ok: true }))
  if (method === 'POST' && !id) {
    const created = { id: mockId(kind.slice(0, 3)), createdAt: new Date().toISOString(), ...body } as Resource
    rows.unshift(created)
    return json(created, 201)
  }
  return fail(405, `${method} isn't supported on ${kind}.`)
}

function metrics() {
  const now = Date.now()
  const series = (name: string, unit: string, base: number, swing: number) => ({
    name,
    unit,
    points: Array.from({ length: 60 }, (_, i) => [
      new Date(now - (59 - i) * 60_000).toISOString(),
      Math.max(0, base + Math.sin(i / 6) * swing + Math.random() * swing * 0.4),
    ]),
  })
  return [series('CPU', '%', 22, 12), series('Memory', '%', 48, 6), series('Network in', 'KB/s', 180, 90), series('Disk write', 'KB/s', 60, 40)]
}

/** The fetch the API client uses when VITE_MOCK=1. A short delay, so loading states show. */
export async function mockFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const request = new Request(new URL(input instanceof Request ? input.url : input, location.origin), init)
  const { pathname, search } = new URL(request.url)
  const text = await request.text()
  await new Promise((done) => setTimeout(done, 120))
  const res = await answer(request.method, pathname.replace(/\/$/, '') || '/', search, text ? JSON.parse(text) : {})
  Object.defineProperty(res, 'url', { value: request.url })
  return res
}
