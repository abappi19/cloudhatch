import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, vi } from 'vitest'
import { db } from '@cloudhatch/db'
import { jobs } from '@cloudhatch/db/schema/jobs.schema'
import { nodes } from '@cloudhatch/db/schema/nodes.schema'
import { orgs, projects } from '@cloudhatch/db/schema/orgs.schema'
import { startFakeIncus } from '@cloudhatch/fake-incus'
import { incus } from '@cloudhatch/incus'
import { runOne } from '@cloudhatch/jobs'
import { engines } from '@cloudhatch/managed'
import { and, eq, lte } from 'drizzle-orm'
import { seal } from '@cloudhatch/feature-iam'
import { configureManaged, managedJobs, managedServicesFeature } from '..'

// The fake Incus knows each engine's image by the alias the framework asks for.
export const images = Object.values(engines).flatMap((engine) => Object.values(engine.versions).map(({ oci }) => `${oci.repository}@${oci.digest}`))
const socket = join(tmpdir(), `cloudhatch-managed-${process.pid}.sock`)

/** Every script run in an instance, with its environment. */
export const execs: { instance: string; script: string; env: Record<string, string> }[] = []
/** How many times the edge config was rewritten. */
export const edge = { applied: 0 }
/** The services that have a bucket of their own. */
export const serviceBuckets = new Set<string>()
/** The project's backup storage. */
export const stored = new Map<string, string>()
/** The exit code the health checks get. */
export const health = { exitCode: 0 }
/** What the next dump writes, by default `dump of <instance>`. */
export const dumps = new Map<string, string>()

/** What SQL statements (`psql -At`, `mariadb -N -B`) answer, and their exit code. */
export const psql = { rows: '', exitCode: 0 }

const checks = /pg_isready|valkey-cli' 'ping|wget/
export const fake = startFakeIncus(socket, {
  images,
  exec: (instance, command, env) => {
    const script = command[0] === 'sh' ? command[2]! : command.join(' ')
    execs.push({ instance, script, env })
    if (checks.test(script)) return { return: health.exitCode, stdout: '' }
    if (script.includes("'-At'") || script.includes("'-N' '-B'")) return { return: psql.exitCode, stdout: Buffer.from(psql.rows).toString('base64') }
    return { return: 0, stdout: Buffer.from(dumps.get(instance) ?? `dump of ${instance}`).toString('base64') }
  },
})
afterAll(async () => {
  vi.useRealTimers()
  await fake.stop()
})

/** What the last restore fed the instance on stdin. */
export const restored = (instance: string) => Buffer.from(fake.files.get(`${instance}:/tmp/cloudhatch-exec.in`) ?? '', 'base64').toString()

configureManaged({
  incus: () => incus({ socket }),
  nic: async (_, subnetId) => ({ type: 'nic', network: `net-${subnetId}` }),
  applyEdge: async () => {
    edge.applied++
  },
  issueCertificate: async (hostname) => ({ certificate: `CERT ${hostname}`, privateKey: seal('KEY'), expiresAt: new Date(Date.now() + 90 * 86_400_000) }),
  ownsZone: async (_, hostname) => hostname.endsWith('.example.com'),
  serviceBucket: {
    grant: async (_, name) => {
      serviceBuckets.add(name)
      return { endpoint: 'http://10.0.0.1:8333', region: 'us-east-1', bucket: `cloudhatch-svc-${name}`, accessKeyId: 'AK', secretAccessKey: 'SK' }
    },
    revoke: async (_, name) => {
      serviceBuckets.delete(name)
    },
  },
  storage: {
    put: async (projectId, key, body) => {
      stored.set(`${projectId}/${key}`, await new Response(body).text())
    },
    get: (projectId, key) => new Blob([stored.get(`${projectId}/${key}`)!]).stream(),
    delete: async (projectId, key) => {
      stored.delete(`${projectId}/${key}`)
    },
  },
  fetch: ((input: string | URL | Request, init?: RequestInit) => umami(new Request(input, init))) as typeof fetch,
})

await db.insert(nodes).values({ name: 'node-1', roles: ['control', 'compute'], status: 'ready', arch: 'x86_64', cpus: 64, memoryMb: 262144 })

/** A fake Umami API: admin/umami until the password is changed, and its websites. */
export const umamiState = { password: 'umami', websites: new Map<string, { name: string; domain: string }>() }
async function umami(req: Request) {
  const path = new URL(req.url).pathname
  const body = req.method === 'GET' || req.method === 'DELETE' ? undefined : await req.json()
  if (path === '/api/auth/login') return body.password === umamiState.password ? Response.json({ token: 'tok' }) : new Response('no', { status: 401 })
  if (req.headers.get('authorization') !== 'Bearer tok') return new Response('no', { status: 401 })
  if (path === '/api/me/password') {
    umamiState.password = body.newPassword
    return Response.json({})
  }
  if (path === '/api/websites' && req.method === 'POST') {
    const id = crypto.randomUUID()
    umamiState.websites.set(id, body)
    return Response.json({ id, ...body })
  }
  const id = path.match(/^\/api\/websites\/([^/]+)/)?.[1]
  if (id && req.method === 'DELETE') return new Response(null, { status: umamiState.websites.delete(id) ? 200 : 404 })
  if (id && path.endsWith('/stats')) return Response.json({ pageviews: 12, visitors: 3, visits: 4, bounces: 1, totaltime: 90 })
  return new Response('not found', { status: 404 })
}

const [org] = await db.insert(orgs).values({ name: 'acme' }).returning()
export const [project] = await db.insert(projects).values({ orgId: org!.id, name: 'web' }).returning()

export const call = async (method: string, path: string, body?: unknown) => {
  const res = await managedServicesFeature.handle(
    new Request(`http://localhost/v1/projects/${project!.id}${path}`, {
      method,
      headers: { authorization: 'Bearer test-admin-token', ...(body ? { 'content-type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    }),
  )
  const text = await res.text()
  return { status: res.status, body: text.startsWith('{') || text.startsWith('[') ? JSON.parse(text) : text }
}

/** Runs every job that is due, moving the clock on to those a step delayed by up to a minute, as a worker would. */
export async function drain() {
  for (let round = 0; round < 1000; round++) {
    while (await runOne(managedJobs, 'test'));
    const soon = new Date(Date.now() + 60_000)
    const next = await db
      .select({ runAt: jobs.runAt })
      .from(jobs)
      .where(and(eq(jobs.status, 'queued'), lte(jobs.runAt, soon)))
      .orderBy(jobs.runAt)
      .get()
    if (!next) return
    vi.setSystemTime(next.runAt.getTime() + 1)
  }
}
