import { expect, test } from 'vitest'
import { call, drain, umamiState } from './fixtures'

test('a site needs the project to have an available Umami', async () => {
  expect((await call('POST', '/analytics/sites', { name: 'Blog', domain: 'blog.example.com' })).status).toBe(409)
})

test('Umami comes with its own PostgreSQL, and its admin password is replaced', async () => {
  const { status, body } = await call('POST', '/managed-services', { name: 'analytics', engine: 'umami', version: '3', size: 'small', subnetId: 'subnet-1' })
  expect(status).toBe(202)
  expect(body.linkedId).toMatch(/^ms-/)
  await drain()
  const services = (await call('GET', '/managed-services')).body.map((s: { name: string; status: string }) => [s.name, s.status])
  expect(services).toEqual([
    ['analytics', 'available'],
    ['analytics-db', 'available'],
  ])
  const { password } = (await call('GET', `/managed-services/${body.id}/credentials`)).body
  expect(umamiState.password).toBe(password)
})

test('adds a site with its tracking snippet, reads its numbers, and deletes it', async () => {
  const created = await call('POST', '/analytics/sites', { name: 'Blog', domain: 'blog.example.com' })
  expect(created.status).toBe(201)
  const site = created.body
  expect(umamiState.websites.get(site.websiteId)).toEqual({ name: 'Blog', domain: 'blog.example.com' })
  const [umami] = (await call('GET', '/managed-services')).body
  expect(site.snippet).toBe(`<script defer src="http://${umami.endpoint}:3000/script.js" data-website-id="${site.websiteId}"></script>`)
  expect((await call('GET', `/analytics/sites/${site.id}`)).body.snippet).toBe(site.snippet)

  const stats = await call('GET', `/analytics/sites/${site.id}/stats?startAt=2026-12-01T00:00:00Z&endAt=2026-12-06T00:00:00Z`)
  expect(stats.body).toMatchObject({ pageviews: 12, visitors: 3 })

  expect((await call('DELETE', `/analytics/sites/${site.id}`)).status).toBe(204)
  expect(umamiState.websites.size).toBe(0)
  expect((await call('GET', '/analytics/sites')).body).toEqual([])
})

test('deleting Umami deletes its database too', async () => {
  const [umami] = (await call('GET', '/managed-services')).body
  await call('DELETE', `/managed-services/${umami.id}?skipFinalBackup=true`)
  await drain()
  expect((await call('GET', '/managed-services')).body).toEqual([])
})
