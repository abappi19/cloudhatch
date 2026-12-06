import { afterAll, expect, test } from 'vitest'
import { eq } from 'drizzle-orm'
import { db } from '@cloudhatch/db'
import { activity } from '@cloudhatch/db/schema/activity.schema'
import { jobs } from '@cloudhatch/db/schema/jobs.schema'
import { orgs, projects } from '@cloudhatch/db/schema/orgs.schema'
import { runOne } from '@cloudhatch/jobs'
import { backupStore, bucketJobs, bucketsFeature, configureBuckets, deleteProjectBuckets, serviceBucket, uploadBackup } from '..'
import { startFakeObjectStore } from './fake-object-store'

const store = startFakeObjectStore()
afterAll(() => store.stop())
configureBuckets({ accessKeySecret: async (id) => ({ CHAKREADER: 'reader-secret', CHAKWRITER: 'writer-secret' })[id] })
const runJobs = async () => {
  while (await runOne(bucketJobs, 'test'));
}

const [org] = await db.insert(orgs).values({ name: 'acme' }).returning()
const [project] = await db.insert(projects).values({ orgId: org!.id, name: 'web' }).returning()
const base = `http://localhost/v1/projects/${project!.id}/buckets`
const call = async (method: string, path = '', body?: unknown) => {
  const res = await bucketsFeature.handle(
    new Request(base + path, {
      method,
      headers: { authorization: 'Bearer test-admin-token', 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
  )
  return { status: res.status, body: res.headers.get('content-type')?.includes('json') ? await res.json() : await res.text() }
}

test('creates a bucket with its CORS rules and expiry, then makes it public and private', async () => {
  const cors = [{ allowedOrigins: ['https://app.example'], allowedMethods: ['GET', 'PUT'] }]
  const created = await call('POST', '', { name: 'assets', cors, expireDays: 30 })
  expect(created).toMatchObject({ status: 202, body: { name: 'assets', status: 'creating', public: false } })
  await runJobs()
  const settings = store.buckets.get('assets')!.settings
  expect(settings.get('cors')).toContain(
    '<AllowedOrigin>https://app.example</AllowedOrigin><AllowedMethod>GET</AllowedMethod><AllowedMethod>PUT</AllowedMethod>',
  )
  expect(settings.get('lifecycle')).toContain('<Days>30</Days>')
  expect(settings.has('policy')).toBe(false)

  await call('PATCH', `/${created.body.id}`, { public: true, cors: [], expireDays: null })
  await runJobs()
  expect(JSON.parse(settings.get('policy')!).Statement[0]).toMatchObject({ Principal: '*', Action: ['s3:GetObject'], Resource: ['arn:aws:s3:::assets/*'] })
  expect([...settings.keys()]).toEqual(['policy'])
  await call('PATCH', `/${created.body.id}`, { public: false })
  await runJobs()
  expect(settings.size).toBe(0)
  expect((await call('GET', `/${created.body.id}`)).body).toMatchObject({ status: 'available', public: false, cors: [], expireDays: null })
})

test('a bucket whose create failed for good shows error, and saving its settings makes it', async () => {
  const created = (await call('POST', '', { name: 'flaky' })).body
  // Its job on the last of its 10 attempts, and the store down for it.
  await db.update(jobs).set({ attempts: 9 }).where(eq(jobs.resourceId, created.id))
  store.failNext = 1
  await runJobs()
  expect((await call('GET', `/${created.id}`)).body.status).toBe('error')
  expect((await call('PATCH', `/${created.id}`, {})).status).toBe(202)
  await runJobs()
  expect((await call('GET', `/${created.id}`)).body.status).toBe('available')
  expect(store.buckets.has('flaky')).toBe(true)
  await call('DELETE', `/${created.id}`)
  await runJobs()
})

test('refuses a taken name and the names kept for cloudhatch', async () => {
  expect((await call('POST', '', { name: 'assets' })).status).toBe(409)
  expect((await call('POST', '', { name: 'cloudhatch-backups-x' })).status).toBe(400)
  expect((await call('POST', '', { name: 'Bad_Name' })).status).toBe(422)
})

test('maps access key grants to identities on the store', async () => {
  const [bucket] = (await call('GET')).body
  expect((await call('PUT', `/${bucket.id}/grants/CHAKREADER`, { access: 'read' })).status).toBe(200)
  await call('PUT', `/${bucket.id}/grants/CHAKWRITER`, { access: 'read-write' })
  expect((await call('PUT', `/${bucket.id}/grants/CHAKNONE`, { access: 'read' })).status).toBe(404)
  await runJobs()
  expect(store.filerJwts.length).toBeGreaterThan(0) // the filer refuses identity writes without one
  expect(store.identities.get('CHAKREADER')).toEqual({
    name: 'CHAKREADER',
    credentials: [{ access_key: 'CHAKREADER', secret_key: 'reader-secret' }],
    actions: ['Read:assets', 'List:assets'],
  })
  expect(store.identities.get('CHAKWRITER')!.actions).toEqual(['Read:assets', 'List:assets', 'Write:assets'])

  expect((await call('DELETE', `/${bucket.id}/grants/CHAKREADER`)).status).toBe(204)
  await runJobs()
  expect(store.identities.has('CHAKREADER')).toBe(false)
  expect((await call('GET', `/${bucket.id}/grants`)).body.map((g: { accessKeyId: string }) => g.accessKeyId)).toEqual(['CHAKWRITER'])
})

test('reports usage, presigns URLs, and deletes only an empty bucket', async () => {
  const [bucket] = (await call('GET')).body
  const objects = store.buckets.get('assets')!.objects
  objects.set('a.txt', { body: new Uint8Array(5), modified: new Date() })
  objects.set('b/c.bin', { body: new Uint8Array(1000), modified: new Date() })
  expect((await call('GET', `/${bucket.id}/usage`)).body).toEqual({ objects: 2, bytes: 1005 })
  expect((await call('GET', `/${bucket.id}/objects`)).body).toMatchObject({
    objects: [{ key: 'a.txt', size: 5 }],
    folders: ['b/'],
    nextContinuationToken: null,
  })
  expect((await call('GET', `/${bucket.id}/objects?prefix=b/`)).body).toMatchObject({ objects: [{ key: 'b/c.bin', size: 1000 }], folders: [] })

  const signed = (await call('POST', `/${bucket.id}/presign`, { key: 'a.txt', method: 'GET', expiresIn: 600 })).body
  const url = new URL(signed.url)
  expect(url.origin + url.pathname).toBe(`${store.url}/assets/a.txt`)
  expect(url.searchParams.get('X-Amz-Expires')).toBe('600')
  expect(url.searchParams.get('X-Amz-Credential')).toMatch(/^CONTROLKEY\//)

  expect((await call('DELETE', `/${bucket.id}`)).status).toBe(409)
  expect((await call('DELETE', `/${bucket.id}/objects?key=b/c.bin`)).status).toBe(204)
  expect([...objects.keys()]).toEqual(['a.txt'])
  objects.clear()
  expect((await call('DELETE', `/${bucket.id}`)).status).toBe(202)
  await runJobs()
  expect(store.buckets.has('assets')).toBe(false)
  expect(store.identities.has('CHAKWRITER')).toBe(false) // its only grant went with the bucket
  expect((await call('GET', `/${bucket.id}`)).status).toBe(404)
  const actions = await db.select({ action: activity.action }).from(activity).where(eq(activity.resourceId, bucket.id))
  expect(actions.map((a) => a.action)).toContain('bucket.delete.done')
})

test('the backup store keeps a project’s files in its own bucket, out of the bucket list', async () => {
  expect(await backupStore.list(project!.id)).toEqual([])
  await backupStore.put(project!.id, 'db/2026-12-06.dump', new Blob(['dump bytes']))
  expect(await new Response(backupStore.get(project!.id, 'db/2026-12-06.dump')).text()).toBe('dump bytes')
  expect((await backupStore.list(project!.id, 'db/')).map((o) => [o.key, o.size])).toEqual([['db/2026-12-06.dump', 10]])
  await backupStore.delete(project!.id, 'db/2026-12-06.dump')
  expect(await backupStore.list(project!.id)).toEqual([])
  expect(store.buckets.has(`cloudhatch-backups-${project!.id}`)).toBe(true)
  expect((await call('GET')).body).toEqual([])

  const file = `${process.env.TMPDIR ?? '/tmp'}/cloudhatch-backup-${process.pid}.db`
  await Bun.write(file, 'control plane copy')
  await uploadBackup({ name: '2026-12-06.db', path: file })
  await uploadBackup({ name: '2026-12-06.db', path: file })
  expect(new TextDecoder().decode(store.buckets.get('cloudhatch-backups')!.objects.get('2026-12-06.db')!.body)).toBe('control plane copy')
})

test("a deleted project's buckets are emptied and deleted, and its backups with them", async () => {
  const bucket = (await call('POST', '', { name: 'leftover' })).body
  await runJobs()
  store.buckets.get('leftover')!.objects.set('x', { body: new Uint8Array(1), modified: new Date() })
  await backupStore.put(project!.id, 'db.dump', new Blob(['x']))
  await deleteProjectBuckets(project!.id)
  await runJobs()
  expect(store.buckets.has('leftover')).toBe(false)
  expect(store.buckets.has(`cloudhatch-backups-${project!.id}`)).toBe(false)
  expect((await call('GET', `/${bucket.id}`)).status).toBe(404)
})

test('a service bucket comes with a key for it alone, the same each time, and goes with its revoke', async () => {
  const first = await serviceBucket.grant(project!.id, 'registry')
  expect(await serviceBucket.grant(project!.id, 'registry')).toEqual(first)
  expect(first).toMatchObject({ endpoint: store.url, region: 'us-east-1', bucket: `cloudhatch-svc-${project!.id}-registry` })
  expect(store.identities.get(first.accessKeyId)).toMatchObject({
    credentials: [{ access_key: first.accessKeyId, secret_key: first.secretAccessKey }],
    actions: [`Read:${first.bucket}`, `List:${first.bucket}`, `Write:${first.bucket}`],
  })
  expect((await serviceBucket.grant(project!.id, 'wal')).accessKeyId).not.toBe(first.accessKeyId)
  store.buckets.get(first.bucket)!.objects.set('blob', { body: new Uint8Array(1), modified: new Date() })
  await serviceBucket.revoke(project!.id, 'registry')
  await serviceBucket.revoke(project!.id, 'registry')
  expect(store.identities.has(first.accessKeyId)).toBe(false)
  expect(store.buckets.has(first.bucket)).toBe(false)
  await expect(serviceBucket.grant(project!.id, 'Bad Name')).rejects.toThrow()
})

test('answers 404 for a project that does not exist, and 401 without a token', async () => {
  const res = await bucketsFeature.handle(
    new Request('http://localhost/v1/projects/prj-none/buckets', { headers: { authorization: 'Bearer test-admin-token' } }),
  )
  expect(res.status).toBe(404)
  expect((await bucketsFeature.handle(new Request(base))).status).toBe(401)
})
