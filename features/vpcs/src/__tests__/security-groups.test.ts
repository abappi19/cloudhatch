import { expect, test } from 'vitest'
import { nicDevice, networkName } from '../index'
import { call, fakeIncus, project, runJobs } from './fixtures'

const { fake, client } = fakeIncus('security-groups')

test('a security group is an Incus ACL that follows its rules, and a NIC device names it', async () => {
  const p = await project('sg-a')
  const vpc = (await call('POST', `/v1/projects/${p.id}/vpcs`, { name: 'sg', cidrBlock: '10.50.0.0/16' })).body
  const subnet = (await call('POST', `/v1/projects/${p.id}/vpcs/${vpc.id}/subnets`, { name: 'app', cidrBlock: '10.50.1.0/24' })).body
  const base = `/v1/projects/${p.id}/security-groups`

  expect(await call('POST', base, { vpcId: vpc.id, name: 'web', ingress: [{ protocol: 'tcp', ports: '99999', cidrBlock: '0.0.0.0/0' }] })).toMatchObject({
    status: 400,
  })
  const group = await call('POST', base, { vpcId: vpc.id, name: 'web', ingress: [{ protocol: 'tcp', ports: '443', cidrBlock: '0.0.0.0/0' }] })
  expect(group).toMatchObject({ status: 202, body: { status: 'pending', egress: [{ protocol: 'all', cidrBlock: '0.0.0.0/0' }] } })
  await runJobs(client)
  expect(fake.acls.get(group.body.id)).toMatchObject({
    ingress: [{ action: 'allow', protocol: 'tcp', destination_port: '443', source: '' }],
    egress: [{ action: 'allow', destination: '' }],
  })

  await call('PUT', `${base}/${group.body.id}`, { ingress: [{ protocol: 'tcp', ports: '22', cidrBlock: '10.0.0.0/8' }], egress: [] })
  await runJobs(client)
  expect(fake.acls.get(group.body.id)).toMatchObject({ ingress: [{ destination_port: '22', source: '10.0.0.0/8' }], egress: [] })
  expect((await call('GET', `${base}/${group.body.id}`)).body.status).toBe('available')

  expect(await nicDevice(p.id, { subnetId: subnet.id, securityGroupIds: [group.body.id] })).toEqual({
    type: 'nic',
    network: networkName(subnet.id),
    'security.acls': group.body.id,
  })

  await call('DELETE', `${base}/${group.body.id}`)
  await runJobs(client)
  expect(fake.acls.has(group.body.id)).toBe(false)
  expect((await call('GET', base)).body).toEqual([])
})

test('a security group being deleted takes no new rules or instances, and deleting it again queues nothing more', async () => {
  const p = await project('sg-deleting')
  const vpc = (await call('POST', `/v1/projects/${p.id}/vpcs`, { name: 'sgd', cidrBlock: '10.51.0.0/16' })).body
  const subnet = (await call('POST', `/v1/projects/${p.id}/vpcs/${vpc.id}/subnets`, { name: 'app', cidrBlock: '10.51.1.0/24' })).body
  const base = `/v1/projects/${p.id}/security-groups`
  const group = (await call('POST', base, { vpcId: vpc.id, name: 'web' })).body
  await runJobs(client)
  expect(await call('DELETE', `${base}/${group.id}`)).toMatchObject({ status: 202 })
  expect(await call('DELETE', `${base}/${group.id}`)).toMatchObject({ status: 202, body: { status: 'deleting' } })
  expect(await call('PUT', `${base}/${group.id}`, { ingress: [], egress: [] })).toMatchObject({ status: 409 })
  await expect(nicDevice(p.id, { subnetId: subnet.id, securityGroupIds: [group.id] })).rejects.toMatchObject({ code: 409 })
  expect((await call('GET', `${base}/${group.id}`)).body.status).toBe('deleting')
  await runJobs(client)
  expect(fake.acls.has(group.id)).toBe(false)
})
