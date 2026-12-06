import { expect, test } from 'vitest'
import { eq } from 'drizzle-orm'
import { db } from '@cloudhatch/db'
import { activity } from '@cloudhatch/db/schema/activity.schema'
import { orgs, projects } from '@cloudhatch/db/schema/orgs.schema'
import { buckets } from '@cloudhatch/feature-buckets'
import { seal } from '@cloudhatch/feature-iam'
import { runOne } from '@cloudhatch/jobs'
import { configureSites, deleteProjectSites, siteJobs, sitesFeature, sitesHaproxy } from '..'

const txt = new Map<string, string[][]>()
const issued: string[] = []
configureSites({
  issueCertificate: async (hostname) => {
    issued.push(hostname)
    return { certificate: `CERT ${hostname}`, privateKey: seal('KEY'), expiresAt: new Date(Date.now() + 90 * 86_400_000) }
  },
  ownsZone: async (_projectId, hostname) => hostname.endsWith('.ours.example'),
  resolveTxt: async (name) => txt.get(name) ?? [],
})
const applied: string[] = []
const jobs = siteJobs({ applyHaproxy: async () => void applied.push((await sitesHaproxy()).config) })
const runJobs = async () => {
  while (await runOne(jobs, 'test'));
}

const [org] = await db.insert(orgs).values({ name: 'acme' }).returning()
const [project] = await db.insert(projects).values({ orgId: org!.id, name: 'web' }).returning()
const [bucket] = await db.insert(buckets).values({ projectId: project!.id, name: 'assets', public: true, status: 'available' }).returning()
const [privateBucket] = await db.insert(buckets).values({ projectId: project!.id, name: 'secret', status: 'available' }).returning()
const call = async (method: string, path = '', body?: unknown) => {
  const res = await sitesFeature.handle(
    new Request(`http://localhost/v1/projects/${project!.id}/sites${path}`, {
      method,
      headers: { authorization: 'Bearer test-admin-token', 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
  )
  return { status: res.status, body: res.headers.get('content-type')?.includes('json') ? await res.json() : await res.text() }
}

test('a site is served only once its TXT record verifies the hostname, then gets a certificate', async () => {
  expect((await call('POST', '', { hostname: 'www.example.com', bucketId: privateBucket!.id })).status).toBe(400)
  const created = await call('POST', '', { hostname: 'www.example.com', bucketId: bucket!.id, spa: true })
  expect(created).toMatchObject({ status: 201, body: { status: 'unverified', verification: { name: '_cloudhatch-verify.www.example.com' } } })
  expect(created.body).not.toHaveProperty('verifyToken')
  expect((await call('POST', '', { hostname: 'www.example.com', bucketId: bucket!.id })).status).toBe(409)
  expect((await sitesHaproxy()).config).toBe('')

  expect((await call('POST', `/${created.body.id}/verify`)).status).toBe(409)
  txt.set(created.body.verification.name, [[created.body.verification.value]])
  expect((await call('POST', `/${created.body.id}/verify`)).body).toEqual({ verified: true })
  await runJobs()
  expect(issued).toEqual(['www.example.com'])
  expect((await call('GET', `/${created.body.id}`)).body).toMatchObject({ status: 'available' })
  // First served over HTTP for the challenge, then over HTTPS with the certificate.
  expect(applied[0]).not.toContain('frontend sites-https')
  const { config, certificates } = await sitesHaproxy()
  expect(config).toContain('frontend sites-https')
  expect(Object.values(certificates)).toEqual(['CERT www.example.com\nKEY'])
})

test("a hostname in one of the project's DNS zones needs no TXT record", async () => {
  const created = await call('POST', '', { hostname: 'blog.ours.example', bucketId: bucket!.id })
  expect((await call('POST', `/${created.body.id}/verify`)).body).toEqual({ verified: true })
  await runJobs()
  expect((await call('GET', `/${created.body.id}`)).body.status).toBe('available')
})

test('a purge moves the site to a new cache and applies it', async () => {
  const [site] = (await call('GET')).body.filter((s: { hostname: string }) => s.hostname === 'www.example.com')
  applied.length = 0
  expect(await call('POST', `/${site.id}/purge`, { prefix: '/img/' })).toMatchObject({ status: 202, body: { purged: '/img/', cacheGeneration: 1 } })
  await runJobs()
  expect(applied).toHaveLength(1)
  expect(applied[0]).toContain(`cache ${site.id}-g1`)
  expect(applied[0]).not.toContain(`cache ${site.id}-g0`)
  const actions = await db.select({ action: activity.action }).from(activity).where(eq(activity.resourceId, site.id))
  expect(actions.map((a) => a.action)).toEqual(['site.provision.done', 'site.purge.done'])
})

test("changes apply, and a deleted project's sites come off the edge nodes", async () => {
  const [site] = (await call('GET')).body
  await call('PATCH', `/${site.id}`, { cacheTtlSeconds: 60, errorDocument: '404.html' })
  await runJobs()
  expect(applied.at(-1)).toContain('max-age 60')
  await deleteProjectSites(project!.id)
  await runJobs()
  expect((await call('GET')).body).toEqual([])
  expect(applied.at(-1)).toBe('')
})
