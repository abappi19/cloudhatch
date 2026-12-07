import { expect, test } from 'vitest'
import { eq } from 'drizzle-orm'
import { db } from '@cloudhatch/db'
import { activity } from '@cloudhatch/db/schema/activity.schema'
import { nodes } from '@cloudhatch/db/schema/nodes.schema'
import { networkName } from '../index'
import { call, fakeIncus, project, runJobs } from './fixtures'

const { fake, client } = fakeIncus('vpcs')

test('a VPC and its subnet become an Incus bridge with NAT and DNS', async () => {
  const p = await project('vpc-a')
  const base = `/v1/projects/${p.id}/vpcs`
  const vpc = await call('POST', base, { name: 'main', cidrBlock: '10.10.0.0/16' })
  expect(vpc).toMatchObject({ status: 201, body: { name: 'main', cidrBlock: '10.10.0.0/16', mode: 'lite' } })
  expect((await call('GET', base)).body).toHaveLength(1)

  const subnets = `${base}/${vpc.body.id}/subnets`
  const subnet = await call('POST', subnets, { name: 'web', cidrBlock: '10.10.1.0/24' })
  expect(subnet).toMatchObject({ status: 202, body: { status: 'pending', nat: true } })
  await runJobs(client)
  expect((await call('GET', `${subnets}/${subnet.body.id}`)).body.status).toBe('available')
  expect(fake.networks.get(networkName(subnet.body.id))).toMatchObject({
    type: 'bridge',
    config: { 'ipv4.address': '10.10.1.1/24', 'ipv4.nat': 'true', 'ipv6.address': 'none', 'dns.domain': 'main.internal' },
  })

  expect(await call('DELETE', `${base}/${vpc.body.id}`)).toMatchObject({ status: 409 })
  expect(await call('DELETE', `${subnets}/${subnet.body.id}`)).toMatchObject({ status: 202, body: { status: 'deleting' } })
  await runJobs(client)
  expect(fake.networks.has(networkName(subnet.body.id))).toBe(false)
  expect((await call('GET', subnets)).body).toEqual([])
  expect(await call('DELETE', `${base}/${vpc.body.id}`)).toMatchObject({ status: 204 })

  const log = await db.select({ action: activity.action }).from(activity).where(eq(activity.projectId, p.id))
  expect(log.map((l) => l.action)).toEqual(['vpc.create.done', 'subnet.create.done', 'subnet.delete.done', 'vpc.delete.done'])
})

test('refuses bad, outside and overlapping blocks, and unknown projects', async () => {
  const p = await project('vpc-b')
  const base = `/v1/projects/${p.id}/vpcs`
  expect(await call('POST', base, { name: 'bad', cidrBlock: '8.8.0.0/16' })).toMatchObject({ status: 400 })
  expect(await call('POST', base, { name: 'Bad Name', cidrBlock: '10.20.0.0/16' })).toMatchObject({ status: 422 })
  const vpc = (await call('POST', base, { name: 'b', cidrBlock: '10.20.0.0/16' })).body
  expect(await call('POST', base, { name: 'b', cidrBlock: '10.21.0.0/16' })).toMatchObject({ status: 409 })
  const subnets = `${base}/${vpc.id}/subnets`
  expect(await call('POST', subnets, { name: 'out', cidrBlock: '10.30.0.0/24' })).toMatchObject({ status: 400 })
  expect(await call('POST', subnets, { name: 'one', cidrBlock: '10.20.0.0/24' })).toMatchObject({ status: 202 })
  expect(await call('POST', subnets, { name: 'two', cidrBlock: '10.20.0.128/25' })).toMatchObject({ status: 409 })
  expect(await call('GET', '/v1/projects/prj-missing/vpcs')).toMatchObject({ status: 404 })
  expect(await call('GET', `${base}/vpc-missing/subnets`)).toMatchObject({ status: 404 })
})

test('with more than one node, subnets are OVN networks on the uplink', async () => {
  await db.insert(nodes).values([
    { name: 'n1', roles: ['compute'] },
    { name: 'n2', roles: ['compute'] },
  ])
  const p = await project('vpc-c')
  const vpc = (await call('POST', `/v1/projects/${p.id}/vpcs`, { name: 'multi', cidrBlock: '10.40.0.0/16' })).body
  expect(vpc.mode).toBe('ovn')
  const subnet = (await call('POST', `/v1/projects/${p.id}/vpcs/${vpc.id}/subnets`, { name: 'db', cidrBlock: '10.40.2.0/24', nat: false })).body
  await runJobs(client)
  expect(fake.networks.get(networkName(subnet.id))).toMatchObject({ type: 'ovn', config: { network: 'UPLINK', 'ipv4.nat': 'false' } })
  await db.delete(nodes)
})
