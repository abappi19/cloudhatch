import { expect, test } from 'vitest'
import { networkName } from '../index'
import { deleteProjectNetworks } from '../services/project-cleanup.service'
import { call, fakeIncus, project, runJobs } from './fixtures'

const { fake, client } = fakeIncus('project-cleanup')

test('deleting a project removes its elastic IPs, security groups, subnets and VPCs, and can run twice', async () => {
  const p = await project('cleanup')
  const base = `/v1/projects/${p.id}`
  const vpc = (await call('POST', `${base}/vpcs`, { name: 'gone', cidrBlock: '10.90.0.0/16' })).body
  const subnet = (await call('POST', `${base}/vpcs/${vpc.id}/subnets`, { name: 'a', cidrBlock: '10.90.1.0/24' })).body
  const group = (await call('POST', `${base}/security-groups`, { vpcId: vpc.id, name: 'web' })).body
  await runJobs(client)
  const eip = (await call('POST', `${base}/elastic-ips`, { address: '203.0.113.90' })).body
  await call('PUT', `${base}/elastic-ips/${eip.id}/association`, { subnetId: subnet.id, privateAddress: '10.90.1.9' })
  await runJobs(client)

  await deleteProjectNetworks(p.id)
  await deleteProjectNetworks(p.id)
  await runJobs(client)

  for (const path of ['vpcs', 'security-groups', 'elastic-ips']) expect((await call('GET', `${base}/${path}`)).body).toEqual([])
  expect(fake.networks.has(networkName(subnet.id))).toBe(false)
  expect(fake.acls.has(group.id)).toBe(false)
})
