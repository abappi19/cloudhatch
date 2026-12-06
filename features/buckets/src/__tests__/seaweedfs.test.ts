import { describe, expect, test } from 'vitest'
import { db } from '@cloudhatch/db'
import { orgs, projects } from '@cloudhatch/db/schema/orgs.schema'
import { runOne } from '@cloudhatch/jobs'
import { backupStore, bucketJobs, bucketsFeature, configureBuckets, serviceBucket, uploadBackup } from '..'

// Against a running object store (vendor/seaweedfs/<version>/run.sh), with CLOUDHATCH_S3_URL,
// CLOUDHATCH_S3_FILER_URL, CLOUDHATCH_S3_ADMIN_KEY and CLOUDHATCH_S3_ADMIN_SECRET set to it and
// CLOUDHATCH_TEST_SEAWEEDFS=1. Skipped otherwise.
describe.skipIf(process.env.CLOUDHATCH_TEST_SEAWEEDFS !== '1')('a running SeaweedFS', () => {
  const keys: Record<string, string> = { [`CHAKR${Date.now()}`]: 'reader-secret-0123456789', [`CHAKW${Date.now()}`]: 'writer-secret-0123456789' }
  const [reader, writer] = Object.keys(keys) as [string, string]
  configureBuckets({ accessKeySecret: async (id) => keys[id] })
  const name = `it-${Date.now()}`
  const url = process.env.CLOUDHATCH_S3_URL!
  const as = (key: string) => new Bun.S3Client({ endpoint: url, bucket: name, region: 'us-east-1', accessKeyId: key, secretAccessKey: keys[key]! })
  const runJobs = async () => {
    while (await runOne(bucketJobs, 'test'));
  }
  // The gateway picks up identity files from the filer within a moment.
  const eventually = async (check: () => Promise<unknown>) => {
    for (let i = 0; ; i++) {
      try {
        return await check()
      } catch (error) {
        if (i === 20) throw error
        await Bun.sleep(250)
      }
    }
  }
  const call = async (method: string, path: string, body?: unknown) => {
    const res = await bucketsFeature.handle(
      new Request(`http://localhost/v1/projects/${project.id}/buckets${path}`, {
        method,
        headers: { authorization: 'Bearer test-admin-token', 'content-type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
    )
    return res.json()
  }
  let project: { id: string }

  test('grants, public reads, presigned URLs and the backup store work end to end', { timeout: 30_000 }, async () => {
    const [org] = await db.insert(orgs).values({ name: 'it' }).returning()
    project = (await db.insert(projects).values({ orgId: org!.id, name: 'it' }).returning())[0]!
    const bucket = await call('POST', '', { name, cors: [{ allowedOrigins: ['*'], allowedMethods: ['GET'] }], expireDays: 7 })
    await call('PUT', `/${bucket.id}/grants/${reader}`, { access: 'read' })
    await call('PUT', `/${bucket.id}/grants/${writer}`, { access: 'read-write' })
    await runJobs()

    await eventually(() => as(writer).write('hello.txt', 'hello'))
    expect(await as(reader).file('hello.txt').text()).toBe('hello')
    await expect(as(reader).write('nope.txt', 'x')).rejects.toThrow()
    expect((await fetch(`${url}/${name}/hello.txt`)).status).toBe(403)

    await call('PATCH', `/${bucket.id}`, { public: true, cors: [], expireDays: null })
    await runJobs()
    expect(await (await fetch(`${url}/${name}/hello.txt`)).text()).toBe('hello')
    expect(await call('GET', `/${bucket.id}/usage`)).toEqual({ objects: 1, bytes: 5 })
    const signed = await call('POST', `/${bucket.id}/presign`, { key: 'up.txt', method: 'PUT', expiresIn: 60 })
    expect((await fetch(signed.url, { method: 'PUT', body: 'via url' })).ok).toBe(true)

    // 12 MiB as a stream, more than one part of a multipart upload.
    const chunk = new Uint8Array(1024 * 1024).fill(7)
    let sent = 0
    const body = new ReadableStream<Uint8Array>({
      pull: (controller) => (sent++ < 12 ? controller.enqueue(chunk) : controller.close()),
    })
    await backupStore.put(project.id, 'dump.bin', body)
    expect((await backupStore.list(project.id)).map((o) => o.size)).toEqual([12 * 1024 * 1024])
    expect((await new Response(backupStore.get(project.id, 'dump.bin')).arrayBuffer()).byteLength).toBe(12 * 1024 * 1024)
    await backupStore.delete(project.id, 'dump.bin')

    const file = `${process.env.TMPDIR ?? '/tmp'}/cloudhatch-it-${process.pid}.db`
    await Bun.write(file, new Uint8Array(3 * 1024 * 1024).fill(1))
    await uploadBackup({ name: `it-${Date.now()}.db`, path: file })
    const admin = new Bun.S3Client({
      endpoint: url,
      bucket: 'cloudhatch-backups',
      region: 'us-east-1',
      accessKeyId: process.env.CLOUDHATCH_S3_ADMIN_KEY,
      secretAccessKey: process.env.CLOUDHATCH_S3_ADMIN_SECRET,
    })
    expect((await admin.list()).contents?.some((o) => o.size === 3 * 1024 * 1024)).toBe(true)

    const service = await serviceBucket.grant(project.id, 'wal')
    const scoped = new Bun.S3Client({
      endpoint: url,
      bucket: service.bucket,
      region: service.region,
      accessKeyId: service.accessKeyId,
      secretAccessKey: service.secretAccessKey,
    })
    await eventually(() => scoped.write('0001.wal', 'wal'))
    await expect(
      new Bun.S3Client({
        endpoint: url,
        bucket: name,
        region: service.region,
        accessKeyId: service.accessKeyId,
        secretAccessKey: service.secretAccessKey,
      }).write('x', 'x'),
    ).rejects.toThrow()
    await serviceBucket.revoke(project.id, 'wal')

    await as(writer).delete('hello.txt')
    await as(writer).delete('up.txt')
    await call('DELETE', `/${bucket.id}`)
    await runJobs()
    await eventually(async () => expect(as(writer).write('x', 'x')).rejects.toThrow())
  })
})
