import { expect, test } from 'vitest'
import { app } from '../app'

const get = (path: string) => app.handle(new Request(`http://localhost${path}`))

test('/health answers without a token', async () => {
  const res = await get('/health')
  expect(res.status).toBe(200)
  expect(await res.text()).toBe('ok')
})

test('the OpenAPI spec is open and lists the routes', async () => {
  const res = await get('/openapi/json')
  expect(res.status).toBe(200)
  const spec = await res.json()
  expect(spec.info.title).toBe('cloudhatch API')
  expect(Object.keys(spec.paths)).toContain('/health')
})

test("the worker runs every feature's jobs that are wired in", async () => {
  const { handlers } = await import('../worker')
  expect(Object.keys(handlers)).toEqual(expect.arrayContaining(['instance.create', 'alarm.evaluate', 'volume.create', 'operations.backup']))
})

test('every resource the API returns carries its ARN', async () => {
  const { db } = await import('@cloudhatch/db')
  const { orgs, projects } = await import('@cloudhatch/db/schema/orgs.schema')
  const [org] = await db.insert(orgs).values({ name: 'arn-org' }).returning()
  const [project] = await db.insert(projects).values({ orgId: org!.id, name: 'arn-project' }).returning()
  const headers = { authorization: 'Bearer test-admin-token', 'content-type': 'application/json' }
  const url = `http://localhost/v1/projects/${project!.id}/key-pairs`
  const made = await (await app.handle(new Request(url, { method: 'POST', headers, body: JSON.stringify({ name: 'laptop' }) }))).json()
  expect(made.arn).toBe(`arn:cloudhatch:ec2:local:${project!.id}:key-pair/${made.id}`)
  const [listed] = await (await app.handle(new Request(url, { headers }))).json()
  expect(listed.arn).toBe(made.arn)
})
