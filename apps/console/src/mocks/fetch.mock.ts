import type { Activity, Instance, Me, Resource } from '../types/resource.type'
import { activityRow, instanceTypes, mockId, projects, seed, seedActivity, seedCluster } from './data.mock'

// The mock layer: a fetch that answers the console's API calls in memory, in the API's shapes. It is on
// only with VITE_MOCK=1 (src/services/api.service.ts), so screens never know. The data lives until the
// page reloads. Open the console with ?fresh to start before setup, signed out. In the mock, the setup
// token is `setup-token`, the admin's password is `password` (or the one setup set) and the two-factor
// code is `123456`.
const fresh = new URLSearchParams(location.search).has('fresh')
const state = {
  setupDone: !fresh,
  // The seeded admin has two-factor on; one made by setup doesn't, as in the API.
  password: 'password',
  totp: !fresh,
  me: fresh ? null : ({ id: 'u-0a1b2c3d4e5f60718', username: 'admin', admin: true } as Me | null),
  cluster: seedCluster(),
  projects: new Map(projects.map((p, i) => [p.id, i === 0 ? seed() : emptyLike(seed())])),
  activity: new Map<string, Activity[]>(),
  records: {} as Record<string, Resource[]>,
  node: 'online',
  draining: 0,
  moves: [
    { instanceId: 'i-web1', name: 'web-1', project: 'default', to: 'node-2' },
    { instanceId: 'i-web2', name: 'web-2', project: 'default', to: 'node-2' },
    { instanceId: 'i-cache', name: 'build-cache', project: 'default', to: null },
  ],
  secretValues: {} as Record<string, string>,
  backups: [{ name: 'cloudhatch-nightly.db', size: 4_194_304, createdAt: new Date(Date.now() - 6 * 3600_000).toISOString() }],
}
for (const [id, data] of state.projects) state.activity.set(id, id === projects[0]!.id ? seedActivity(data.instances!) : [])

function emptyLike(collections: Record<string, Resource[]>) {
  return Object.fromEntries(Object.keys(collections).map((k) => [k, [] as Resource[]]))
}

const r0 = (prefix: string, name: string, extra: object): Resource => ({ id: mockId(prefix), name, createdAt: new Date().toISOString(), ...extra })
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
const fail = (status: number, message: string, extra: object = {}) => json({ message, ...extra }, status)

// The instance actions: the state each passes through, and where it settles.
const ACTIONS: Record<string, [Instance['state'], Instance['state']]> = {
  start: ['pending', 'running'],
  stop: ['stopping', 'stopped'],
  reboot: ['rebooting', 'running'],
}

const settle = (row: Resource, to: string) => setTimeout(() => (row.state = to), 1500)

function metric(name: string) {
  const [unit, base, swing] = ({ cpu: ['percent', 22, 12], memory: ['bytes', 9e8, 1e8] } as Record<string, [string, number, number]>)[name] ?? [
    'bytes/s',
    2e5,
    1e5,
  ]
  const now = Date.now()
  const points = Array.from({ length: 60 }, (_, i) => ({
    time: new Date(now - (59 - i) * 60_000).toISOString(),
    value: Math.max(0, base + Math.sin(i / 6) * swing + Math.random() * swing * 0.4),
  }))
  return { metric: name, unit, points }
}

async function answer(method: string, path: string, query: URLSearchParams, body: Record<string, unknown>): Promise<Response> {
  if (path === '/v1/setup' && method === 'GET') return json({ done: state.setupDone, clusterName: state.setupDone ? 'home-lab' : null })
  if (path === '/v1/setup' && method === 'POST') {
    if (state.setupDone || body.token !== 'setup-token')
      return fail(401, 'That setup token is wrong or already used. Run `cloudhatch setup-token` for a new one.')
    state.setupDone = true
    const admin = body.admin as { username: string; password: string }
    state.password = admin.password
    return json({ ok: true }, 201)
  }
  if (path === '/v1/iam/sessions' && method === 'POST') {
    if (body.password !== state.password) return fail(401, 'Wrong username, password or code.')
    if (state.totp && !body.code) return fail(401, 'Enter the code from your authenticator app.', { totp: true })
    if (state.totp && body.code !== '123456') return fail(401, 'Wrong username, password or code.')
    state.me = { id: mockId('u'), username: String(body.username), admin: true }
    return json(state.me)
  }
  if (path === '/v1/iam/sessions' && method === 'DELETE') return ((state.me = null), json({ ok: true }))
  if (!state.me) return fail(401, 'Sign in first.')
  if (path === '/v1/iam/me') return json({ principal: { kind: 'user', id: state.me.id }, user: { ...state.me, totpEnabled: state.totp } })
  if (path === '/v1/iam/totp' && method === 'POST') {
    if (state.totp) return fail(409, 'TOTP is already on. Turn it off first.')
    return json({ secret: 'JBSWY3DPEHPK3PXP', uri: `otpauth://totp/cloudhatch:${state.me.username}?secret=JBSWY3DPEHPK3PXP&issuer=cloudhatch` })
  }
  if (path === '/v1/iam/totp/confirm' || (path === '/v1/iam/totp' && method === 'DELETE')) {
    if (body.code !== '123456') return fail(400, 'Wrong code, or TOTP is off.')
    state.totp = method === 'POST'
    return json({ ok: true })
  }
  if (path === '/v1/projects') return json(projects)
  if (path === '/v1/resource-types')
    return json([
      {
        type: 'vpc',
        description: 'A private network',
        input: { properties: { name: { type: 'string' }, cidrBlock: { type: 'string', description: 'Such as 10.0.0.0/16' } }, required: ['name', 'cidrBlock'] },
        outputs: ['id'],
        replaceOn: ['cidrBlock'],
        updatable: false,
      },
      {
        type: 'subnet',
        description: 'An address range in a VPC',
        input: {
          properties: { vpcId: { type: 'string' }, name: { type: 'string' }, cidrBlock: { type: 'string' }, nat: { type: 'boolean' } },
          required: ['vpcId', 'name', 'cidrBlock'],
        },
        outputs: ['id'],
        replaceOn: [],
        updatable: false,
      },
    ])
  if (path === '/v1/instance-types') return json(instanceTypes)
  if (path === '/v1/cluster/health') return json(health())
  if (path === '/v1/cluster/backups' && method === 'POST') {
    setTimeout(() => state.backups.unshift({ name: `cloudhatch-${Date.now()}.db`, size: 4_194_304, createdAt: new Date().toISOString() }), 500)
    return new Response(null, { status: 202 })
  }
  if (path === '/v1/cluster/backups') return json(state.backups)

  // Node maintenance: the drain preview (agent7's coming route), drain, and its end. The moves finish one
  // every few seconds once the node drains.
  const drain = path.match(/^\/v1\/nodes\/([^/]+)\/drain(\/preview)?$/)
  if (drain) {
    if (drain[2])
      return json({
        moves: state.draining ? state.moves.slice(0, Math.max(0, state.moves.length - Math.floor((Date.now() - state.draining) / 2500))) : state.moves,
      })
    state.node = method === 'POST' ? 'draining' : 'online'
    state.draining = method === 'POST' ? Date.now() : 0
    return json({ id: drain[1], status: state.node })
  }
  if (path === '/v1/iam/tokens' && method === 'POST')
    return json({ id: mockId('tok'), name: body.name, createdAt: new Date().toISOString(), token: 'chtk_mock0123456789' }, 201)
  if (path === '/v1/iam/access-keys' && method === 'POST') {
    const key = {
      id: `CHAK${mockId('x').slice(2, 18).toUpperCase()}`,
      name: body.name ?? null,
      createdAt: new Date().toISOString(),
      secret: 'mock-secret-0123456789abcdef',
    }
    state.cluster['access-keys']!.unshift({ ...key, secret: undefined, name: String(key.name ?? key.id) } as unknown as Resource)
    return json(key, 201)
  }
  const cluster = path.match(/^\/v1\/iam\/(users|access-keys)(?:\/([^/]+))?$/)
  if (cluster) return collection(method, state.cluster[cluster[1]!]!, cluster[2], body, cluster[1]!)

  const m = path.match(/^\/v1\/projects\/([^/]+)\/(.+)$/)
  const data = m && state.projects.get(m[1]!)
  if (!m || !data) return fail(404, `No route for ${method} ${path} in the mock layer.`)
  const project = m[1]!
  const rest = m[2]!
  const activity = state.activity.get(project)!
  const log = (row: Resource, verb: string, message: string) =>
    activity.unshift(activityRow('instance', row.id, `instance.${verb}.done`, state.me!.username, message))
  if (rest === 'activity') {
    const resourceId = query.get('resourceId')
    return json({ items: resourceId ? activity.filter((a) => a.resourceId === resourceId) : activity, next: null })
  }
  if (rest === 'metrics') return json(metric(query.get('metric') ?? 'cpu'))
  const member = rest.match(/^members(?:\/([^/]+))?$/)
  if (member) return members(project, method, member[1], body)
  const site = rest.match(/^analytics\/sites(?:\/([^/]+))?$/)
  if (site) return collection(method, data['analytics/sites']!, site[1], body, 'analytics/sites')
  const subnet = rest.match(/^vpcs\/([^/]+)\/subnets(?:\/([^/]+))?$/)
  if (subnet) {
    const rows = data.subnets!
    if (method === 'GET' && !subnet[2]) return json(rows.filter((r) => r.vpcId === subnet[1]))
    return collection(method, rows, subnet[2], { ...body, vpcId: subnet[1] }, 'subnets')
  }
  const record = rest.match(/^dns-zones\/([^/]+)\/records(?:\/([^/]+))?$/)
  if (record) {
    state.records[record[1]!] ??= [r0('rec', '@', { type: 'A', ttl: 300, values: ['203.0.113.11'] })]
    const rows = state.records[record[1]!]!
    return collection(method, rows, record[2], { ...body, zoneId: record[1] }, 'records')
  }
  const creds = rest.match(/^managed-services\/([^/]+)\/credentials$/)
  if (creds) {
    const row = data['managed-services']!.find((x) => x.id === creds[1])
    if (!row) return fail(404, 'Managed service not found')
    return json({ username: row.username, password: 'mock-pass-0123', url: `redis://default:mock-pass-0123@${row.endpoint}:${row.port}` })
  }
  const secret = rest.match(/^secrets\/([^/]+)\/(value|versions)$/)
  if (secret) {
    const row = data.secrets!.find((x) => x.id === secret[1])
    if (!row) return fail(404, 'Secret not found')
    if (secret[2] === 'value') return json(state.secretValues[row.id] ?? 'hunter2-but-longer')
    state.secretValues[row.id] = String(body.value)
    row.latestVersion = Number(row.latestVersion) + 1
    return json(row, 201)
  }
  const [kind, id, action] = rest.split('/') as [string, string?, string?]
  // The mock's preview checks only that there are five fields, then answers the next five hours.
  if (kind === 'schedules' && id === 'preview') {
    if (String(body.cron).trim().split(/\s+/).length !== 5)
      return fail(400, `${body.cron} needs five fields: minute, hour, day of month, month and day of week.`)
    return json({ runs: Array.from({ length: 5 }, (_, i) => new Date(Math.ceil(Date.now() / 3600_000 + i) * 3600_000).toISOString()) })
  }
  // Stacks go by name. A plan creates each resource the template names that the stack doesn't have yet.
  if (kind === 'stacks' && id) {
    const stack = data.stacks!.find((s) => s.name === id)
    const made = [{ name: 'network', type: 'vpc', physicalId: 'vpc-0a1b2c', inputs: {}, attributes: {}, dependsOn: [] }]
    if (action === 'plan') {
      const named = [...String(body.template).matchAll(/^ {2}([\w-]+):\n {4}type: ([\w-]+)/gm)].map(([, name, type]) => ({ name: name!, type: type! }))
      return json({ changes: named.map((n) => ({ ...n, action: stack && n.name === 'network' ? 'no-op' : 'create' })) })
    }
    if (action === 'drift') return json(made.map((m) => ({ name: m.name, type: m.type, id: m.physicalId, status: 'in-sync', differences: [] })))
    if (method === 'PUT') {
      const row = stack ?? ({ id: mockId('stk'), name: id, createdAt: new Date().toISOString(), outputs: {}, parameters: {} } as unknown as Resource)
      if (!stack) data.stacks!.unshift(row)
      Object.assign(row, { template: body.template, status: 'applying' })
      setTimeout(() => Object.assign(row, { status: 'applied', updatedAt: new Date().toISOString() }), 1500)
      return json(row, 202)
    }
    if (!stack) return fail(404, 'Stack not found.')
    if (method === 'DELETE') {
      stack.status = 'deleting'
      return json({ message: `Deleting stack ${id}.` }, 202)
    }
    return json({ ...stack, resources: made })
  }
  if (kind === 'schedules' && id && action === 'runs') {
    const at = (h: number) => new Date(Date.now() - h * 3600_000).toISOString()
    return json([
      { id: mockId('run'), scheduleId: id, scheduledFor: at(21), startedAt: at(21), finishedAt: at(20.999), status: 'succeeded', detail: 'HTTP 200' },
      {
        id: mockId('run'),
        scheduleId: id,
        scheduledFor: at(45),
        startedAt: at(45),
        finishedAt: at(44.99),
        status: 'failed',
        detail: 'HTTP 503 Service Unavailable',
      },
    ])
  }
  if (kind === 'sites' && id && (action === 'verify' || action === 'purge')) {
    const site = data.sites!.find((s) => s.id === id)
    if (!site) return fail(404, 'Site not found')
    if (action === 'purge') return json({ ok: true }, 202)
    Object.assign(site, { verifiedAt: new Date().toISOString(), status: 'provisioning' })
    setTimeout(() => Object.assign(site, { status: 'available', certificateExpiresAt: new Date(Date.now() + 90 * 86_400_000).toISOString() }), 1500)
    return json({ verified: true })
  }
  if (kind === 'sites' && method === 'POST' && !id) {
    const host = String(body.hostname)
    const site = {
      id: mockId('site'),
      name: host,
      createdAt: new Date().toISOString(),
      ...body,
      status: 'unverified',
      verifiedAt: null,
      certificateExpiresAt: null,
      verification: { name: `_cloudhatch-verify.${host}`, value: 'cloudhatch-site-verification=7b21d0' },
    } as unknown as Resource
    data.sites!.unshift(site)
    return json(site, 201)
  }
  if ((kind === 'schedules' || kind === 'sites') && id && method === 'PATCH') {
    const row = data[kind]!.find((s) => s.id === id)
    return row ? json(Object.assign(row, body), 202) : fail(404, 'Not found')
  }
  // A new secret keeps its value apart and starts at version 1, as in the API.
  if (kind === 'secrets' && method === 'POST' && !id) {
    const { value, ...meta } = body
    const created = { id: mockId('sec'), createdAt: new Date().toISOString(), latestVersion: 1, ...meta } as unknown as Resource
    state.secretValues[created.id] = String(value)
    data.secrets!.unshift(created)
    return json(created, 201)
  }
  if (id && kind === 'secrets' && method === 'GET') {
    const row = data.secrets!.find((x) => x.id === id)
    return row
      ? json({ ...row, versions: Array.from({ length: Number(row.latestVersion) }, (_, i) => ({ version: i + 1, createdAt: row.createdAt })).reverse() })
      : fail(404, 'Secret not found')
  }
  if (action === 'restore' && method === 'POST') return json({ ok: true }, 202)
  const rows = data[kind]
  if (!rows) return fail(404, `No route for ${method} ${path} in the mock layer.`)
  const row = id ? rows.find((x) => x.id === id) : undefined
  if (id && !row) return fail(404, `No ${kind} has the ID ${id}.`)

  if (kind === 'instances' && row && action === 'user-data') return json({ userData: row.userData ?? null })
  if (kind === 'instances' && row && action && method === 'POST') {
    const step = ACTIONS[action]
    if (!step) return fail(404, `Unknown action ${action}.`)
    row.state = step[0]
    settle(row, step[1])
    log(row, action, `${action[0]!.toUpperCase()}${action.slice(1)}ed ${row.name}`.replace('Stoped', 'Stopped'))
    return json(row, 202)
  }
  if (kind === 'instances' && method === 'POST' && !id) {
    const created = {
      id: mockId('i'),
      projectId: project,
      kind: 'vm',
      keyPairId: null,
      userData: null,
      subnetId: null,
      nodeId: 'node-5f1c0a7e2b9d84c63',
      ...body,
      state: 'pending',
      createdAt: new Date().toISOString(),
    } as unknown as Instance
    rows.unshift(created)
    settle(created, 'running')
    log(created, 'create', `Launched ${created.name}`)
    return json(created, 202)
  }
  if (kind === 'instances' && row && method === 'DELETE') {
    row.state = 'shutting-down'
    settle(row, 'terminated')
    return json(row, 202)
  }
  return collection(method, rows, id, body, kind)
}

const memberRows = new Map<string, { userId: string; username: string; role: string; createdAt: string }[]>()

function members(project: string, method: string, user: string | undefined, body: Record<string, unknown>) {
  const rows = memberRows.get(project) ?? []
  memberRows.set(project, rows)
  if (method === 'GET') return json(rows)
  const at = rows.findIndex((m) => m.userId === user)
  if (method === 'DELETE') return at < 0 ? fail(404, 'That user is not a member.') : (rows.splice(at, 1), json({ ok: true }))
  const found = state.cluster.users!.find((u) => u.id === user)
  if (!found) return fail(404, 'No such user.')
  if (at >= 0) rows[at]!.role = String(body.role)
  else rows.push({ userId: found.id, username: found.name, role: String(body.role), createdAt: new Date().toISOString() })
  return json({ userId: user, role: body.role })
}

function health() {
  const failed = state.activity.get(projects[0]!.id)!.filter((a) => a.action.endsWith('.failed'))
  return {
    status: failed.length ? 'degraded' : 'ok',
    database: true,
    nodes: [
      { id: 'node-5f1c0a7e2b9d84c63', name: 'node-1', status: state.node, roles: ['control', 'compute', 'storage'], lastSeenAt: new Date().toISOString() },
    ],
    services: [
      { name: 'incus', configured: true, up: true },
      { name: 'object store', configured: true, up: true },
      { name: 'metrics', configured: false, up: false },
    ],
    jobs: {
      queued: 0,
      running: 1,
      failedLastDay: failed.length,
      recentFailures: failed.map((a) => ({ id: mockId('job'), kind: 'volume.attach', resourceId: a.resourceId, error: a.message, failedAt: a.createdAt })),
    },
    lastBackup: state.backups[0] ?? null,
  }
}

// Plain list, get, create and delete for every other collection.
function collection(method: string, rows: Resource[], id: string | undefined, body: Record<string, unknown>, kind: string) {
  const row = id ? rows.find((x) => x.id === id) : undefined
  if (id && !row) return fail(404, `No ${kind} has the ID ${id}.`)
  if (method === 'GET') return json(row ?? rows)
  if (method === 'DELETE' && row) return (rows.splice(rows.indexOf(row), 1), new Response(null, { status: 204 }))
  if (method === 'POST' && !id) {
    // A new resource starts out creating, then becomes available, as the API's jobs do.
    const created = { id: mockId(kind.slice(0, 3)), createdAt: new Date().toISOString(), name: body.address, ...body, status: 'creating' } as Resource
    setTimeout(() => (created.status = 'available'), 1500)
    rows.unshift(created)
    return json(created, 201)
  }
  return fail(405, `${method} isn't supported on ${kind}.`)
}

/** The fetch the API client uses when VITE_MOCK=1. A short delay, so loading states show. */
export async function mockFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const request = new Request(new URL(input instanceof Request ? input.url : input, location.origin), init)
  const { pathname, searchParams } = new URL(request.url)
  const text = await request.text()
  await new Promise((done) => setTimeout(done, 120))
  const res = await answer(request.method, pathname.replace(/\/$/, '') || '/', searchParams, text ? JSON.parse(text) : {})
  Object.defineProperty(res, 'url', { value: request.url })
  return res
}
