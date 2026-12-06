import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, vi } from 'vitest'
import { db } from '@cloudhatch/db'
import { jobs } from '@cloudhatch/db/schema/jobs.schema'
import { orgs, projects } from '@cloudhatch/db/schema/orgs.schema'
import { startFakeIncus } from '@cloudhatch/fake-incus'
import { incus, type InstancesPost } from '@cloudhatch/incus'
import { runOne } from '@cloudhatch/jobs'
import { engines, type Command } from '@cloudhatch/managed'
import { and, eq, lte } from 'drizzle-orm'
import { configureManaged, managedJobs, managedServicesFeature } from '..'

// The fake Incus knows each engine's image by the alias the framework asks for.
const images = Object.values(engines).flatMap((engine) => Object.values(engine.versions).map(({ oci }) => `${oci.repository}@${oci.digest}`))
const socket = join(tmpdir(), `cloudhatch-managed-${process.pid}.sock`)
const fake = startFakeIncus(socket, { images })
afterAll(async () => {
  vi.useRealTimers()
  await fake.stop()
})

/** Every command run in an instance, and what it was given on stdin. */
export const execs: { instance: string; command: Command; input?: string }[] = []
/** Each config update, by instance. */
export const updates: { instance: string; config: Record<string, string> }[] = []
/** The project's backup storage. */
export const stored = new Map<string, string>()
/** The exit code the next health checks get. */
export const health = { exitCode: 0 }

const client = (project: string) => incus({ socket, project })
configureManaged({
  incus: (projectId) => {
    const c = client(projectId)
    return {
      create: (spec) => c.instances.create(spec as unknown as InstancesPost), // the fake checks only the alias
      get: (name) => c.instances.get(name),
      setState: (name, state) => c.instances.setState(name, state),
      delete: (name) => c.instances.delete(name),
      wait: (id) => c.operations.wait(id),
      update: async (instance, config) => {
        updates.push({ instance, config })
        return c.instances.setState(instance, { action: 'start' }) // an operation that succeeds
      },
      address: async (name) => ((await c.instances.get(name)).status === 'Running' ? '10.0.0.5' : undefined),
      exec: async (instance, command, input) => {
        execs.push({ instance, command, input: input && (await input.text()) })
        const check = command.command[0] === 'pg_isready' || command.command.includes('ping') || command.command[0] === 'wget'
        return { exitCode: check ? health.exitCode : 0, output: new Blob([`dump of ${instance}`]) }
      },
    }
  },
  nic: async (_, subnetId) => ({ type: 'nic', network: `net-${subnetId}` }),
  storage: {
    put: async (projectId, key, body) => {
      stored.set(`${projectId}/${key}`, await body.text())
    },
    get: async (projectId, key) => new Blob([stored.get(`${projectId}/${key}`)!]),
  },
  fetch: ((input: string | URL | Request, init?: RequestInit) => umami(new Request(input, init))) as typeof fetch,
})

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
