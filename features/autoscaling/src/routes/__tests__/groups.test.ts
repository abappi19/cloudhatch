import { expect, test } from 'vitest'
import { db } from '@cloudhatch/db'
import { orgs, projects } from '@cloudhatch/db/schema/orgs.schema'
import { autoscalingFeature } from '../..'

const [org] = await db.insert(orgs).values({ name: 'acme' }).returning()
const [project] = await db.insert(projects).values({ orgId: org!.id, name: 'web' }).returning()
const call = (method: string, path = '', body?: unknown, projectId = project!.id) =>
  autoscalingFeature.handle(
    new Request(`http://localhost/v1/projects/${projectId}/autoscaling-groups${path}`, {
      method,
      headers: { authorization: 'Bearer test-admin-token', 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
  )
const group = { name: 'web', launchTemplate: { instanceType: 't2.small', image: 'debian/12' }, minSize: 1, maxSize: 4, targetValue: 50 }

test('creates a group at its min size, and refuses bad sizes and a name in use', async () => {
  const res = await call('POST', '', group)
  expect(res.status).toBe(201)
  expect(await res.json()).toMatchObject({ name: 'web', desiredCapacity: 1, targetMetric: 'cpu', status: 'active' })
  expect((await call('POST', '', group)).status).toBe(409)
  expect((await call('POST', '', { ...group, name: 'x', minSize: 5 })).status).toBe(400)
})

test('changes desired within min and max, and deletes', async () => {
  const [{ id }] = (await (await call('GET')).json()) as { id: string }[]
  expect((await (await call('PATCH', `/${id}`, { desiredCapacity: 3 })).json()).desiredCapacity).toBe(3)
  expect((await call('PATCH', `/${id}`, { desiredCapacity: 9 })).status).toBe(400)
  expect((await (await call('GET', `/${id}`)).json()).instances).toEqual([])
  expect((await call('DELETE', `/${id}`)).status).toBe(202)
  expect((await (await call('GET', `/${id}`)).json()).status).toBe('deleting')
})

test('an unknown project or group is refused', async () => {
  expect((await call('GET', '', undefined, 'prj-nope')).status).toBe(404)
  expect((await call('GET', '/asg-nope')).status).toBe(404)
})

test('never shows the launch template’s user data, which often holds secrets', async () => {
  const secret = { ...group, name: 'secret', launchTemplate: { ...group.launchTemplate, userData: '#cloud-config\npassword: hunter2\n' } }
  const created = await (await call('POST', '', secret)).json()
  const shown = [created, await (await call('GET', `/${created.id}`)).json(), ...(await (await call('GET')).json())]
  for (const g of shown) expect(JSON.stringify(g)).not.toContain('hunter2')
  expect(JSON.stringify(await (await call('PATCH', `/${created.id}`, { desiredCapacity: 2 })).json())).not.toContain('hunter2')
})
