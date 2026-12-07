import { eq } from 'drizzle-orm'
import { afterAll, afterEach, expect, test, vi } from 'vitest'
import { db } from '@cloudhatch/db'
import { jobs } from '@cloudhatch/db/schema/jobs.schema'
import { nodes } from '@cloudhatch/db/schema/nodes.schema'
import { orgs, projects } from '@cloudhatch/db/schema/orgs.schema'
import { startFakeIncus } from '@cloudhatch/fake-incus'
import { autoscalingFeature } from '@cloudhatch/feature-autoscaling'
import { runOne } from '@cloudhatch/jobs'
import { handlers } from '../worker'

// The worker's own handlers, with auto-scaling driving real instances on a fake Incus.
const socket = vi.hoisted(() => `${process.env.TMPDIR ?? '/tmp'}/cloudhatch-autoscaling-${process.pid}.sock`)
vi.mock('@cloudhatch/feature-nodes', async (original) => {
  const { incus } = await import('@cloudhatch/incus')
  return { ...(await original<object>()), incusFor: (project?: string) => incus({ socket, project }) }
})
const fake = startFakeIncus(socket, { images: ['debian/12/cloud'] })
afterAll(() => fake.stop())
afterEach(() => vi.useRealTimers())

const [org] = await db.insert(orgs).values({ name: 'acme' }).returning()
const [project] = await db.insert(projects).values({ orgId: org!.id, name: 'web' }).returning()
await db.insert(nodes).values({ name: 'node-1', roles: ['compute'], status: 'ready', arch: 'x86_64', cpus: 64, memoryMb: 262144, kvm: true })

const call = async (method: string, path: string, body?: unknown) =>
  (
    await autoscalingFeature.handle(
      new Request(`http://localhost/v1/projects/${project!.id}/autoscaling-groups${path}`, {
        method,
        headers: { authorization: 'Bearer test-admin-token', 'content-type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
    )
  ).json()

let now = Date.now()
// A minute on: the group's job comes due, and every job runs until none is left.
async function tick() {
  now += 60_000
  vi.useFakeTimers({ toFake: ['Date'], now })
  while (await runOne(handlers, 'test'));
}
const running = () => [...fake.instances.values()].filter((i) => i.status === 'Running').length

test('a group scales out and in with real instances', async () => {
  // A long grace keeps the instances out of service, so no metric is read and only the sizes drive it.
  const group = await call('POST', '', {
    name: 'web',
    launchTemplate: { instanceType: 't2.small', image: 'debian-12' },
    minSize: 1,
    maxSize: 3,
    targetValue: 50,
    healthCheckGraceSeconds: 3600,
  })
  await tick()
  await tick()
  expect(running()).toBe(1)

  await call('PATCH', `/${group.id}`, { desiredCapacity: 3 })
  await tick()
  await tick()
  expect(running()).toBe(3)

  await call('PATCH', `/${group.id}`, { desiredCapacity: 1 })
  await tick()
  await tick()
  expect(running()).toBe(1)
  expect(await db.select({ status: jobs.status }).from(jobs).where(eq(jobs.status, 'failed'))).toEqual([])
})
