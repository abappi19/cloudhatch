import { expect, test } from 'vitest'
import { eq } from 'drizzle-orm'
import { db } from '@cloudhatch/db'
import { jobs } from '@cloudhatch/db/schema/jobs.schema'
import { env } from '@cloudhatch/core/consts/env'
import { networkName, publicAddressOf } from '../index'
import { call, fakeIncus, project, runJobs } from './fixtures'

const { fake, client } = fakeIncus('elastic-ips')

test('an elastic IP forwards to an address in a subnet while associated', async () => {
  const p = await project('eip-a')
  const vpc = (await call('POST', `/v1/projects/${p.id}/vpcs`, { name: 'eip', cidrBlock: '10.60.0.0/16' })).body
  const subnets = `/v1/projects/${p.id}/vpcs/${vpc.id}/subnets`
  const subnet = (await call('POST', subnets, { name: 'pub', cidrBlock: '10.60.1.0/24' })).body
  await runJobs(client)
  const base = `/v1/projects/${p.id}/elastic-ips`

  expect(await call('POST', base, { address: 'nope' })).toMatchObject({ status: 400 })
  const eip = await call('POST', base, { address: '203.0.113.7' })
  expect(eip).toMatchObject({ status: 201, body: { address: '203.0.113.7', status: 'allocated' } })
  expect(await call('POST', base, { address: '203.0.113.7' })).toMatchObject({ status: 409 })

  const association = `${base}/${eip.body.id}/association`
  expect(await call('PUT', association, { subnetId: subnet.id, privateAddress: '10.61.0.5' })).toMatchObject({ status: 400 })
  expect(await call('PUT', association, { subnetId: subnet.id, privateAddress: '10.60.1.5', instanceId: 'i-1' })).toMatchObject({ status: 202 })
  await runJobs(client)
  expect(fake.networkChildren.get(`${networkName(subnet.id)}/forwards`)?.get('203.0.113.7')).toMatchObject({ config: { target_address: '10.60.1.5' } })
  expect((await call('GET', `${base}/${eip.body.id}`)).body).toMatchObject({ status: 'associated', instanceId: 'i-1' })
  expect(await publicAddressOf(p.id, 'i-1')).toBe('203.0.113.7')
  expect(await publicAddressOf(p.id, 'i-2')).toBeUndefined()
  expect(await call('DELETE', `${base}/${eip.body.id}`)).toMatchObject({ status: 409 })
  expect(await call('DELETE', `${subnets}/${subnet.id}`)).toMatchObject({ status: 409 })

  expect(await call('DELETE', association)).toMatchObject({ status: 202 })
  await runJobs(client)
  expect(fake.networkChildren.get(`${networkName(subnet.id)}/forwards`)?.size).toBe(0)
  expect(await call('DELETE', `${base}/${eip.body.id}`)).toMatchObject({ status: 204 })
})

test('elastic IPs count against the public IP quota', async () => {
  const p = await project('eip-quota')
  const base = `/v1/projects/${p.id}/elastic-ips`
  expect(await call('PUT', `/v1/projects/${p.id}/quotas/publicIps`, { limit: 1 })).toMatchObject({ status: 200 })
  const first = (await call('POST', base, { address: '198.51.100.1' })).body
  expect(await call('POST', base, { address: '198.51.100.2' })).toMatchObject({ status: 403 })
  await call('DELETE', `${base}/${first.id}`)
  expect(await call('POST', base, { address: '198.51.100.2' })).toMatchObject({ status: 201 })
})

test("without a named address, an elastic IP takes the next free one in the cluster's public range", async () => {
  const p = await project('eip-pool')
  const base = `/v1/projects/${p.id}/elastic-ips`
  expect(await call('POST', base, {})).toMatchObject({ status: 400 })
  env.CLOUDHATCH_OVN_PUBLIC_RANGE = '198.51.100.8/30'
  try {
    expect((await call('POST', base, {})).body.address).toBe('198.51.100.9')
    expect((await call('POST', base, {})).body.address).toBe('198.51.100.10')
    expect(await call('POST', base, {})).toMatchObject({ status: 409 })
  } finally {
    env.CLOUDHATCH_OVN_PUBLIC_RANGE = undefined
  }
})

test('an association that keeps failing leaves the elastic IP allocated, so it can be released', async () => {
  const p = await project('eip-fail')
  const vpc = (await call('POST', `/v1/projects/${p.id}/vpcs`, { name: 'eipf', cidrBlock: '10.62.0.0/16' })).body
  const subnet = (await call('POST', `/v1/projects/${p.id}/vpcs/${vpc.id}/subnets`, { name: 'pub', cidrBlock: '10.62.1.0/24' })).body
  await runJobs(client)
  fake.networks.delete(networkName(subnet.id)) // Incus lost the network: making the forward fails
  const base = `/v1/projects/${p.id}/elastic-ips`
  const eip = (await call('POST', base, { address: '203.0.113.9' })).body
  expect(await call('PUT', `${base}/${eip.id}/association`, { subnetId: subnet.id, privateAddress: '10.62.1.5' })).toMatchObject({ status: 202 })
  await db.update(jobs).set({ maxAttempts: 1 }).where(eq(jobs.resourceId, eip.id))
  await runJobs(client)
  expect((await call('GET', `${base}/${eip.id}`)).body).toMatchObject({ status: 'allocated', subnetId: null })
  expect(await call('DELETE', `${base}/${eip.id}`)).toMatchObject({ status: 204 })
})
