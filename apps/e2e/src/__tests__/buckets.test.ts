import { CreateBucketCommand, DeleteObjectCommand, GetObjectCommand, ListObjectsV2Command, PutObjectCommand, S3Client } from '@aws-sdk/client-s3'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, test } from 'vitest'
import { signedIn, startStack, until } from './stack'

// S3 needs a real object store. With CLOUDHATCH_TEST_SEAWEEDFS=1 and CLOUDHATCH_SEAWEEDFS_BIN set to a `weed`
// binary (vendor/seaweedfs/<version>/manifest.json), this starts SeaweedFS through our run script on its
// default ports, then cloudhatch serve against it. Skipped otherwise.
const RUN = new URL('../../../../vendor/seaweedfs/4.56/run.sh', import.meta.url).pathname
const weed = process.env.CLOUDHATCH_SEAWEEDFS_BIN
const enabled = process.env.CLOUDHATCH_TEST_SEAWEEDFS === '1' && Boolean(weed && existsSync(weed))
const S3 = 'http://127.0.0.1:8333'

async function startSeaweedfs() {
  const dir = mkdtempSync(join(tmpdir(), 'cloudhatch-seaweedfs-'))
  const secret = () => crypto.randomUUID().replaceAll('-', '')
  const keys = {
    CLOUDHATCH_S3_ADMIN_KEY: `CHS3${secret().slice(0, 16).toUpperCase()}`,
    CLOUDHATCH_S3_ADMIN_SECRET: secret(),
    CLOUDHATCH_S3_FILER_JWT_KEY: secret(),
    CLOUDHATCH_SEAWEEDFS_FILER_READ_JWT_KEY: secret(),
    CLOUDHATCH_SEAWEEDFS_VOLUME_JWT_KEY: secret(),
    CLOUDHATCH_SEAWEEDFS_VOLUME_READ_JWT_KEY: secret(),
  }
  const proc = Bun.spawn(['sh', RUN], {
    env: { ...process.env, ...keys, CLOUDHATCH_SEAWEEDFS_BIN: weed, CLOUDHATCH_SEAWEEDFS_DIR: dir },
    stdout: 'ignore',
    stderr: 'ignore',
  })
  afterAll(async () => {
    proc.kill()
    await proc.exited
    rmSync(dir, { recursive: true, force: true })
  })
  await until(
    () =>
      fetch(S3).then(
        () => true,
        () => false,
      ),
    'SeaweedFS to answer',
    60_000,
  )
  // cloudhatch serve reads the same keys from its environment, as the installer's env file gives them.
  Object.assign(process.env, keys, { CLOUDHATCH_S3_URL: S3, CLOUDHATCH_S3_FILER_URL: 'http://127.0.0.1:8888' })
}

describe.skipIf(!enabled)('S3 against SeaweedFS (set CLOUDHATCH_TEST_SEAWEEDFS=1 and CLOUDHATCH_SEAWEEDFS_BIN to run)', async () => {
  if (enabled) await startSeaweedfs()
  const stack = enabled ? await startStack() : undefined
  const session = stack && (await signedIn(stack))

  test('an access key granted on a bucket uses it with the S3 SDK; presigned URLs, public reads and delete work', { timeout: 120_000 }, async () => {
    const { api, inProject, waitFor } = session!
    const key = (await api('POST', '/v1/iam/access-keys', { name: 's3' })).body
    const name = `e2e-${Date.now()}`
    const bucket = (await inProject('POST', '/buckets', { name })).body
    await waitFor(`/buckets/${bucket.id}`, (b) => b.status === 'available', 'the bucket')
    expect((await inProject('PUT', `/buckets/${bucket.id}/grants/${key.id}`, { access: 'read-write' })).status).toBe(200)
    const s3 = new S3Client({ region: 'us-east-1', endpoint: S3, forcePathStyle: true, credentials: { accessKeyId: key.id, secretAccessKey: key.secret } })

    // The grant reaches the store's gateway within a moment.
    await until(
      () =>
        s3.send(new PutObjectCommand({ Bucket: name, Key: 'hello.txt', Body: 'hello' })).then(
          () => true,
          () => false,
        ),
      'the grant',
    )
    expect((await s3.send(new ListObjectsV2Command({ Bucket: name }))).Contents?.map((o) => o.Key)).toEqual(['hello.txt'])
    expect(await (await s3.send(new GetObjectCommand({ Bucket: name, Key: 'hello.txt' }))).Body!.transformToString()).toBe('hello')
    await expect(s3.send(new CreateBucketCommand({ Bucket: `${name}-other` }))).rejects.toThrow() // a granted key makes no buckets
    expect((await fetch(`${S3}/${name}/hello.txt`)).status).toBe(403)

    const get = (await inProject('POST', `/buckets/${bucket.id}/presign`, { key: 'hello.txt', method: 'GET', expiresIn: 60 })).body
    expect(await (await fetch(get.url)).text()).toBe('hello')
    const put = (await inProject('POST', `/buckets/${bucket.id}/presign`, { key: 'up.txt', method: 'PUT', expiresIn: 60 })).body
    expect((await fetch(put.url, { method: 'PUT', body: 'uploaded' })).ok).toBe(true)

    await inProject('PATCH', `/buckets/${bucket.id}`, { public: true })
    await waitFor(`/buckets/${bucket.id}`, (b) => b.status === 'available' && b.public, 'the bucket to be public')
    expect(await (await fetch(`${S3}/${name}/up.txt`)).text()).toBe('uploaded')
    expect((await inProject('GET', `/buckets/${bucket.id}/usage`)).body).toEqual({ objects: 2, bytes: 13 })

    expect((await inProject('DELETE', `/buckets/${bucket.id}`)).status).toBe(409) // not empty
    await s3.send(new DeleteObjectCommand({ Bucket: name, Key: 'hello.txt' }))
    await s3.send(new DeleteObjectCommand({ Bucket: name, Key: 'up.txt' }))
    expect((await inProject('DELETE', `/buckets/${bucket.id}`)).status).toBe(202)
    await until(async () => (await inProject('GET', `/buckets/${bucket.id}`)).status === 404, 'the bucket to be deleted')
    await until(
      () =>
        s3.send(new PutObjectCommand({ Bucket: name, Key: 'x', Body: 'x' })).then(
          () => false,
          () => true,
        ),
      'the key to lose its grant',
    )
  })

  test('a deleted access key loses its bucket access on the store', { timeout: 120_000 }, async () => {
    const { api, inProject, waitFor } = session!
    const key = (await api('POST', '/v1/iam/access-keys', { name: 'gone' })).body
    const name = `e2e-gone-${Date.now()}`
    const bucket = (await inProject('POST', '/buckets', { name })).body
    await waitFor(`/buckets/${bucket.id}`, (b) => b.status === 'available', 'the bucket')
    await inProject('PUT', `/buckets/${bucket.id}/grants/${key.id}`, { access: 'read-write' })
    const s3 = new S3Client({ region: 'us-east-1', endpoint: S3, forcePathStyle: true, credentials: { accessKeyId: key.id, secretAccessKey: key.secret } })
    const works = () =>
      s3.send(new ListObjectsV2Command({ Bucket: name })).then(
        () => true,
        () => false,
      )
    await until(works, 'the grant')
    expect((await api('DELETE', `/v1/iam/access-keys/${key.id}`)).status).toBe(200)
    await until(async () => !(await works()), 'the deleted key to lose its access')
    expect((await inProject('GET', `/buckets/${bucket.id}/grants`)).body).toEqual([])
  })
})
