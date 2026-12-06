import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3'
import { expect, test } from 'vitest'
import { signedIn, startStack } from './stack'

// Buckets need a real object store: run with CLOUDHATCH_TEST_SEAWEEDFS=1 and the CLOUDHATCH_S3_* variables
// pointing at a SeaweedFS (vendor/seaweedfs) to include them.
const seaweedfs = process.env.CLOUDHATCH_TEST_SEAWEEDFS === '1'
const stack = seaweedfs ? await startStack() : undefined
const session = stack && (await signedIn(stack))

test.skipIf(!seaweedfs)('a bucket an access key can put objects in and get them back from with the S3 SDK', async () => {
  const { api, inProject, waitFor } = session!
  const key = (await api('POST', '/v1/iam/access-keys', { name: 's3' })).body
  const bucket = (await inProject('POST', '/buckets', { name: `e2e-${Date.now()}` })).body
  await waitFor(`/buckets/${bucket.name}`, (b) => b.status === 'available', 'the bucket')
  await inProject('PUT', `/buckets/${bucket.name}/grants/${key.id}`, { access: 'read-write' })
  const s3 = new S3Client({
    region: 'us-east-1',
    endpoint: process.env.CLOUDHATCH_S3_URL,
    forcePathStyle: true,
    credentials: { accessKeyId: key.id, secretAccessKey: key.secret },
  })
  await s3.send(new PutObjectCommand({ Bucket: bucket.name, Key: 'hello.txt', Body: 'hello' }))
  const got = await s3.send(new GetObjectCommand({ Bucket: bucket.name, Key: 'hello.txt' }))
  expect(await got.Body!.transformToString()).toBe('hello')
})
