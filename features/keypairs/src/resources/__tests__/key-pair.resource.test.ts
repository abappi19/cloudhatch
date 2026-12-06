import { expect, test } from 'vitest'
import { db } from '@cloudhatch/db'
import { orgs, projects } from '@cloudhatch/db/schema/orgs.schema'
import { resourceType } from '@cloudhatch/resources'
import '../..'

const [org] = await db.insert(orgs).values({ name: 'acme' }).returning()
const [project] = await db.insert(projects).values({ orgId: org!.id, name: 'web' }).returning()
const ctx = { projectId: project!.id, principal: null, actor: 'stack' }
const keyPair = resourceType('cloudhatch::compute::key-pair')!

test('creates, reads and deletes a key pair, and refuses a name in use', async () => {
  const { id, attributes } = await keyPair.create(ctx, { name: 'deploy' })
  expect(await keyPair.read(ctx, id)).toMatchObject({ input: { name: 'deploy' }, attributes: { fingerprint: attributes.fingerprint }, ready: true })
  await expect(keyPair.create(ctx, { name: 'deploy' })).rejects.toThrow('already exists')
  await keyPair.delete(ctx, id)
  expect(await keyPair.read(ctx, id)).toBeUndefined()
})
