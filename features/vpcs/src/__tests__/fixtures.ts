import { afterAll } from 'vitest'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Elysia } from 'elysia'
import { db } from '@cloudhatch/db'
import { orgs, projects } from '@cloudhatch/db/schema/orgs.schema'
import { startFakeIncus } from '@cloudhatch/fake-incus'
import { projects as projectsFeature } from '@cloudhatch/feature-projects'
import { incus } from '@cloudhatch/incus'
import { runOne } from '@cloudhatch/jobs'
import { vpcJobs, vpcsFeature } from '../index'

/** A fake Incus for this test file, and a client to it. */
export function fakeIncus(name: string) {
  const socket = join(tmpdir(), `cloudhatch-${name}-${process.pid}.sock`)
  const fake = startFakeIncus(socket)
  afterAll(() => fake.stop())
  return { fake, client: incus({ socket }) }
}

/** A project to put things in. */
export async function project(name: string) {
  const [org] = await db
    .insert(orgs)
    .values({ name: `org-${name}` })
    .returning()
  return (await db.insert(projects).values({ orgId: org!.id, name }).returning())[0]!
}

const app = new Elysia().use(vpcsFeature).use(projectsFeature)

/** Calls the API as the admin. */
export async function call(method: string, path: string, body?: unknown) {
  const res = await app.handle(
    new Request(`http://localhost${path}`, {
      method,
      headers: { authorization: 'Bearer test-admin-token', ...(body ? { 'content-type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    }),
  )
  const text = await res.text()
  return { status: res.status, body: text && res.headers.get('content-type')?.includes('json') ? JSON.parse(text) : text }
}

/** Runs every due job to the end. */
export async function runJobs(client: ReturnType<typeof incus>) {
  const handlers = vpcJobs(client)
  while (await runOne(handlers, 'test'));
}
