import { test } from 'vitest'
import { signedIn, startStack } from './stack'

const stack = await startStack()
const { inProject, waitFor } = await signedIn(stack)

test('creates a managed PostgreSQL in a subnet', async () => {
  const vpc = (await inProject('POST', '/vpcs', { name: 'main', cidr: '10.0.0.0/16' })).body
  const subnet = (await inProject('POST', `/vpcs/${vpc.id}/subnets`, { name: 'db', cidr: '10.0.1.0/24' })).body
  await waitFor(`/vpcs/${vpc.id}/subnets/${subnet.id}`, (s) => s.status === 'available', 'the subnet')
  const service = (
    await inProject('POST', '/managed-services', { name: 'db', engine: 'postgresql', version: '17', size: 'small', storageGb: 10, subnetId: subnet.id })
  ).body
  await waitFor(`/managed-services/${service.id}`, (s) => s.status === 'available', 'the database to be available')
})
