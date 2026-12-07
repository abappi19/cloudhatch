import { test } from 'vitest'
import { signedIn, startStack } from './stack'

// Skipped for the MVP, and listed as unverified: the fake Incus has no PostgreSQL image, so a managed
// PostgreSQL can't come up here. The managed-services feature's own tests cover its API and jobs.
test.skip('creates a managed PostgreSQL in a subnet', async () => {
  const stack = await startStack()
  const { inProject, waitFor } = await signedIn(stack)
  const vpc = (await inProject('POST', '/vpcs', { name: 'main', cidrBlock: '10.0.0.0/16' })).body
  const subnet = (await inProject('POST', `/vpcs/${vpc.id}/subnets`, { name: 'db', cidrBlock: '10.0.1.0/24' })).body
  await waitFor(`/vpcs/${vpc.id}/subnets/${subnet.id}`, (s) => s.status === 'available', 'the subnet')
  const service = (
    await inProject('POST', '/managed-services', { name: 'db', engine: 'postgresql', version: '17', size: 'small', storageGb: 10, subnetId: subnet.id })
  ).body
  await waitFor(`/managed-services/${service.id}`, (s) => s.status === 'available', 'the database to be available').catch(async (e) => {
    throw new Error(`${e.message}: ${JSON.stringify((await inProject('GET', `/managed-services/${service.id}`)).body)}`)
  })
})
