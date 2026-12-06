import { expect, test } from 'vitest'
import { db } from '@cloudhatch/db'
import { orgs, projects } from '@cloudhatch/db/schema/orgs.schema'
import { activityFeature, recordActivity } from '..'

const [org] = await db.insert(orgs).values({ name: 'acme' }).returning()
const [project] = await db.insert(projects).values({ orgId: org!.id, name: 'web' }).returning()
const [other] = await db.insert(projects).values({ orgId: org!.id, name: 'other' }).returning()
for (const [resourceId, action] of [
  ['i-1', 'instance.create.done'],
  ['i-2', 'instance.create.failed'],
  ['i-1', 'instance.stop.done'],
])
  await recordActivity({ projectId: project!.id, resourceType: 'instance', resourceId: resourceId!, action: action!, actor: 'admin' })
await recordActivity({ projectId: other!.id, resourceType: 'instance', resourceId: 'i-9', action: 'instance.create.done', actor: 'admin' })

const list = async (query = '', token = 'test-admin-token', projectId = project!.id) => {
  const res = await activityFeature.handle(
    new Request(`http://localhost/v1/projects/${projectId}/activity${query}`, { headers: { authorization: `Bearer ${token}` } }),
  )
  return { status: res.status, body: res.status === 200 ? await res.json() : undefined }
}

test("lists the project's activity newest first, and only its own", async () => {
  const { status, body } = await list()
  expect(status).toBe(200)
  expect(body.items.map((e: { action: string }) => e.action)).toEqual(['instance.stop.done', 'instance.create.failed', 'instance.create.done'])
  expect(body.next).toBeNull()
})

test('filters by resource and action', async () => {
  expect((await list('?resourceId=i-1')).body.items).toHaveLength(2)
  expect((await list('?action=instance.create.failed')).body.items.map((e: { resourceId: string }) => e.resourceId)).toEqual(['i-2'])
})

test('pages with limit and next', async () => {
  const first = (await list('?limit=2')).body
  expect(first.items).toHaveLength(2)
  const second = (await list(`?limit=2&before=${first.next}`)).body
  expect(second.items.map((e: { action: string }) => e.action)).toEqual(['instance.create.done'])
  expect(second.next).toBeNull()
})

test('needs a token and a project that exists', async () => {
  expect((await list('', 'wrong-token-wrong-token')).status).toBe(401)
  expect((await list('', undefined, 'prj-nope')).status).toBe(404)
})
