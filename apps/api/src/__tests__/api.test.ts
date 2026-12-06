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
