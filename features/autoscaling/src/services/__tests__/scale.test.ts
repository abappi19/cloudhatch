import { eq } from 'drizzle-orm'
import { afterEach, expect, test, vi } from 'vitest'
import { db } from '@cloudhatch/db'
import { activity } from '@cloudhatch/db/schema/activity.schema'
import { jobs } from '@cloudhatch/db/schema/jobs.schema'
import { orgs, projects } from '@cloudhatch/db/schema/orgs.schema'
import { runOne } from '@cloudhatch/jobs'
import { autoscalingHandlers, type InstancesApi, type TargetGroupsApi } from '../..'
import { createGroup, deleteGroup, findGroup } from '../groups.service'

const [org] = await db.insert(orgs).values({ name: 'acme' }).returning()
const [project] = await db.insert(projects).values({ orgId: org!.id, name: 'web' }).returning()

// Fakes for features/instances and features/load-balancers: instances by launch token, targets by ID.
const launched = new Map<string, string>() // token → instance
const running = new Set<string>()
const targets = new Set<string>()
const instances: InstancesApi = {
  async launch({ token }) {
    if (!launched.has(token)) launched.set(token, `i-${launched.size + 1}`)
    running.add(launched.get(token)!)
    return launched.get(token)!
  },
  async terminate({ instanceId }) {
    running.delete(instanceId)
  },
  status: async (_, instanceId) => (running.has(instanceId) ? 'running' : undefined),
}
const targetGroups: TargetGroupsApi = {
  async register({ instanceId }) {
    targets.add(instanceId)
  },
  async deregister({ instanceId }) {
    targets.delete(instanceId)
  },
}
let cpu: number | undefined
const handlers = autoscalingHandlers({ instances, targetGroups, query: async () => (cpu === undefined ? [] : [{ time: new Date(), value: cpu }]) })

let now = new Date('2026-01-01T00:00:00Z').getTime()
afterEach(() => vi.useRealTimers())
// Moves the clock on and runs the group's job once.
async function tick(id: string, minutes = 1) {
  now += minutes * 60_000
  vi.useFakeTimers({ toFake: ['Date'], now })
  await db
    .update(jobs)
    .set({ runAt: new Date(now) })
    .where(eq(jobs.resourceId, id))
  expect(await runOne(handlers, 'test')).toBe(true)
  return (await findGroup(project!.id, id))!
}

vi.useFakeTimers({ toFake: ['Date'], now })
const group = await createGroup(
  project!.id,
  {
    name: 'web',
    launchTemplate: { instanceType: 't2.small', image: 'debian/12' },
    minSize: 2,
    maxSize: 6,
    targetValue: 50,
    targetGroupId: 'tg-1',
    healthCheckGraceSeconds: 120,
  },
  { actor: 'admin' },
)
vi.useRealTimers()
if (typeof group === 'string') throw new Error(group)

test('launches up to min, and puts instances in service after their grace', async () => {
  let g = await tick(group.id)
  expect(g.instances).toHaveLength(2)
  expect(g.instances.every((i) => i.status === 'pending')).toBe(true)
  expect(targets.size).toBe(0)
  g = await tick(group.id, 2)
  expect(g.instances.every((i) => i.status === 'in_service')).toBe(true)
  expect([...targets].sort()).toEqual(['i-1', 'i-2'])
})

test('scales out at once to ceil(current × metric / target)', async () => {
  cpu = 90
  const g = await tick(group.id)
  expect(g.desiredCapacity).toBe(4) // ceil(2 × 90 / 50)
  expect(g.instances).toHaveLength(4)
  expect(targets.size).toBe(2) // the new two are in their grace
})

test('scales in one at a time, after the scale-in cooldown', async () => {
  cpu = 5
  let g = await tick(group.id, 3) // the new ones are in service, but only 3 minutes since scaling
  expect(g.desiredCapacity).toBe(4)
  g = await tick(group.id, 3)
  expect(g.desiredCapacity).toBe(3)
  expect(g.instances).toHaveLength(3)
  expect(targets.has('i-1')).toBe(false) // the oldest went first
  expect(running.has('i-1')).toBe(false)
})

test('replaces an instance that stopped running', async () => {
  cpu = 50
  running.delete('i-2')
  const g = await tick(group.id)
  expect(g.instances.map((i) => i.instanceId)).not.toContain('i-2')
  expect(g.instances).toHaveLength(3) // a new one was launched in its place
})

test('a deleted group terminates its instances, then ends its job', async () => {
  await deleteGroup(project!.id, group.id, { actor: 'admin' })
  now += 1000
  expect(await runOne(handlers, 'test')).toBe(true)
  expect(await findGroup(project!.id, group.id)).toBeUndefined()
  expect(running.size).toBe(0)
  expect(targets.size).toBe(0)
  const [job] = await db.select().from(jobs).where(eq(jobs.resourceId, group.id))
  expect(job!.status).toBe('done')
  const history = (await db.select().from(activity).where(eq(activity.resourceId, group.id))).map((a) => a.action)
  expect(history).toContain('autoscaling.desired.change')
  expect(history.at(-1)).toBe('autoscaling.scale.done')
})
