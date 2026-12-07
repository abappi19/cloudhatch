import { afterAll, expect, test } from 'vitest'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { db } from '@cloudhatch/db'
import { nodes } from '@cloudhatch/db/schema/nodes.schema'
import { orgs, projects } from '@cloudhatch/db/schema/orgs.schema'
import { startFakeIncus } from '@cloudhatch/fake-incus'
import { instances } from '@cloudhatch/feature-instances'
import type { LogLine } from '@cloudhatch/feature-logs'
import { incus } from '@cloudhatch/incus'
import { onNodeHeartbeat } from '../heartbeat'

const socket = join(tmpdir(), `cloudhatch-heartbeat-test-${process.pid}.sock`)
const fake = startFakeIncus(socket)
afterAll(() => fake.stop())
const local = incus({ socket })

test("a heartbeat records each running instance's state and ships its new console lines once", async () => {
  const [org] = await db.insert(orgs).values({ name: 'acme' }).returning()
  const [project] = await db.insert(projects).values({ orgId: org!.id, name: 'web' }).returning()
  const [node] = await db
    .insert(nodes)
    .values({ name: 'node-1', roles: ['compute'] })
    .returning()
  const row = { projectId: project!.id, nodeId: node!.id, name: 'web', kind: 'container' as const, instanceType: 't2.micro', imageId: 'debian-12' }
  const [up] = await db
    .insert(instances)
    .values({ ...row, state: 'running' })
    .returning()
  await db.insert(instances).values({ ...row, name: 'off', state: 'stopped' })
  await local.operations.wait(
    (await local.instances.create({ name: up!.id, type: 'container', source: { type: 'image', alias: 'debian/12' }, start: true })).id,
  )

  const recorded: [string, number | undefined][] = []
  const shipped: LogLine[][] = []
  const deps = {
    incus: () => local,
    record: async (_p: string, id: string, state: { memory?: { usage: number } }) => void recorded.push([id, state.memory?.usage]),
    ship: async (lines: LogLine[]) => void shipped.push(lines),
  }
  await onNodeHeartbeat(node!.id, deps)
  await onNodeHeartbeat(node!.id, deps)
  expect(recorded).toEqual([
    [up!.id, 256 * 1024 ** 2],
    [up!.id, 256 * 1024 ** 2],
  ])
  expect(shipped).toEqual([[{ projectId: project!.id, resourceId: up!.id, stream: 'console', message: `${up!.id} login: ` }], []])
})
