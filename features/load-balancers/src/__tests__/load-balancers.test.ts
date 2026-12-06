import { expect, test } from 'vitest'
import { env } from '@cloudhatch/core/consts/env'
import { eq } from 'drizzle-orm'
import { db } from '@cloudhatch/db'
import { nodes } from '@cloudhatch/db/schema/nodes.schema'
import { networkName } from '@cloudhatch/feature-vpcs'
import { loadBalancers } from '../db/load-balancers.schema'
import { haproxyOnEdgeNodes, targetGroupsApi } from '../index'
import { deleteProjectLoadBalancers } from '../services/project-cleanup.service'
import { call, edge, fake, network, runJobs } from './fixtures'

test('an application load balancer is a frontend in the shared HAProxy, and follows its targets', async () => {
  const { base, vpc, subnet } = await network('alb', '10.70.0.0/16')
  const web = (
    await call('POST', `${base}/target-groups`, {
      vpcId: vpc.id,
      name: 'web',
      protocol: 'http',
      port: 8080,
      healthCheck: { path: '/health' },
      targets: [{ address: '10.70.0.5' }],
    })
  ).body
  const api = (await call('POST', `${base}/target-groups`, { vpcId: vpc.id, name: 'api', protocol: 'http', port: 3000 })).body
  expect(
    await call('POST', `${base}/target-groups`, { vpcId: vpc.id, name: 'out', protocol: 'http', port: 80, targets: [{ address: '10.99.0.1' }] }),
  ).toMatchObject({ status: 400 })

  const lb = { name: 'front', type: 'application', subnetId: subnet.id, address: '192.0.2.20' }
  const https = { protocol: 'https', port: 443, targetGroupId: web.id, rules: [{ host: 'api.example.com', targetGroupId: api.id }] }
  expect(await call('POST', `${base}/load-balancers`, { ...lb, listeners: [https] })).toMatchObject({ status: 400 }) // no certificate
  expect(await call('POST', `${base}/load-balancers`, { ...lb, listeners: [{ protocol: 'tcp', port: 22, targetGroupId: web.id }] })).toMatchObject({
    status: 400,
  })
  expect(await call('POST', `${base}/load-balancers`, { ...lb, listeners: [{ ...https, rules: [{ host: 'a b', targetGroupId: api.id }] }] })).toMatchObject({
    status: 422,
  })

  const created = await call('POST', `${base}/load-balancers`, { ...lb, listeners: [{ ...https, certificate: 'PEM' }] })
  expect(created).toMatchObject({ status: 202, body: { engine: 'haproxy', status: 'pending' } })
  expect(created.body.certificates).toBeUndefined()
  expect(await call('POST', `${base}/load-balancers`, { ...lb, name: 'clash', listeners: [{ ...https, certificate: 'PEM' }] })).toMatchObject({ status: 409 })
  const [row] = await db.select().from(loadBalancers).where(eq(loadBalancers.id, created.body.id))
  expect(row!.certificates[443]).toMatch(/^v1\./) // sealed at rest
  await runJobs()
  expect((await call('GET', `${base}/load-balancers/${created.body.id}`)).body.status).toBe('available')
  expect(edge.certificates).toEqual({ [`${created.body.id}-443.pem`]: 'PEM' })
  expect(edge.config).toContain(`use_backend ${api.id} if { hdr(host),field(1,:) -i api.example.com }`)
  expect(edge.config).toContain('server t0 10.70.0.5:8080 check')

  await call('PUT', `${base}/target-groups/${web.id}/targets`, { targets: [{ address: '10.70.0.6', port: 9000 }] })
  await runJobs()
  expect(edge.config).toContain('server t0 10.70.0.6:9000 check')
  expect(await call('DELETE', `${base}/target-groups/${web.id}`)).toMatchObject({ status: 409 })
  expect(await call('DELETE', `${base}/vpcs/${vpc.id}/subnets/${subnet.id}`)).toMatchObject({
    status: 409,
    body: `The subnet is still used by load balancer ${created.body.id}.`,
  })

  expect(await call('DELETE', `${base}/load-balancers/${created.body.id}`)).toMatchObject({ status: 202 })
  await runJobs()
  expect(edge.config).not.toContain(created.body.id)
  expect((await call('GET', `${base}/load-balancers`)).body).toEqual([])
  await call('DELETE', `${base}/vpcs/${vpc.id}/subnets/${subnet.id}`)
  await runJobs()
  expect(await call('DELETE', `${base}/vpcs/${vpc.id}`)).toMatchObject({ status: 409, body: expect.stringContaining('target group') })
  expect(await call('DELETE', `${base}/target-groups/${web.id}`)).toMatchObject({ status: 204 })
})

test('a network load balancer in OVN mode is an Incus load balancer on the subnet', async () => {
  await db.insert(nodes).values([
    { name: 'n1', roles: ['compute'] },
    { name: 'n2', roles: ['compute'] },
  ])
  const { base, vpc, subnet } = await network('nlb', '10.80.0.0/16')
  const db5432 = (
    await call('POST', `${base}/target-groups`, {
      vpcId: vpc.id,
      name: 'db',
      protocol: 'tcp',
      port: 5432,
      targets: [{ address: '10.80.0.5' }, { address: '10.80.0.6' }],
    })
  ).body
  const lb = (
    await call('POST', `${base}/load-balancers`, {
      name: 'db',
      type: 'network',
      subnetId: subnet.id,
      address: '198.51.100.4',
      listeners: [{ protocol: 'tcp', port: 5432, targetGroupId: db5432.id }],
    })
  ).body
  expect(lb.engine).toBe('ovn')
  await runJobs()
  const lbs = fake.networkChildren.get(`${networkName(subnet.id)}/load-balancers`)!
  expect(lbs.get('198.51.100.4')).toMatchObject({
    backends: [
      { name: `${db5432.id}-0`, target_address: '10.80.0.5', target_port: '5432' },
      { name: `${db5432.id}-1`, target_address: '10.80.0.6', target_port: '5432' },
    ],
    ports: [{ protocol: 'tcp', listen_port: '5432', target_backend: [`${db5432.id}-0`, `${db5432.id}-1`] }],
  })

  // The autoscaler's register and deregister, each safe to repeat.
  const targets = targetGroupsApi(async () => '10.80.0.7')
  const input = { projectId: lb.projectId, targetGroupId: db5432.id, instanceId: 'i-7' }
  await targets.register(input)
  await targets.register(input)
  await runJobs()
  expect((lbs.get('198.51.100.4')!.backends as unknown[]).length).toBe(3)
  await targets.deregister(input)
  await targets.deregister(input)
  await runJobs()
  expect((lbs.get('198.51.100.4')!.backends as unknown[]).length).toBe(2)

  await call('DELETE', `${base}/load-balancers/${lb.id}`)
  await runJobs()
  expect(lbs.size).toBe(0)
  await db.delete(nodes)
})

test('with no ready node, the HAProxy config has nowhere to go and the job retries', async () => {
  await expect(haproxyOnEdgeNodes({ config: '', certificates: {} })).rejects.toThrow('No edge node or control-plane node is ready to run the load balancers.')
})

test('deleting a project removes its load balancers and target groups', async () => {
  const { base, project, vpc, subnet } = await network('gone', '10.95.0.0/16')
  const group = (await call('POST', `${base}/target-groups`, { vpcId: vpc.id, name: 'web', protocol: 'http', port: 80 })).body
  const lb = (
    await call('POST', `${base}/load-balancers`, {
      name: 'web',
      type: 'application',
      subnetId: subnet.id,
      address: '192.0.2.95',
      listeners: [{ protocol: 'http', port: 80, targetGroupId: group.id }],
    })
  ).body
  await runJobs()
  await deleteProjectLoadBalancers(project.id)
  await deleteProjectLoadBalancers(project.id)
  await runJobs()
  expect((await call('GET', `${base}/load-balancers`)).body).toEqual([])
  expect((await call('GET', `${base}/target-groups`)).body).toEqual([])
  expect(edge.config).not.toContain(lb.id)
})

test('without an edge node, the config goes to the control-plane node only, never to compute nodes', async () => {
  const [control, compute] = await db
    .insert(nodes)
    .values([
      { name: 'cp', roles: ['control', 'compute'], status: 'ready' },
      { name: 'worker', roles: ['compute'], status: 'ready' },
    ])
    .returning()
  const sent: string[] = []
  const call = async (nodeId: string) => {
    sent.push(nodeId)
    return { status: 200, body: null }
  }
  await haproxyOnEdgeNodes({ config: '', certificates: {} }, call)
  expect(sent).toEqual([control!.id])
  await db
    .update(nodes)
    .set({ roles: ['compute', 'edge'] })
    .where(eq(nodes.id, compute!.id))
  sent.length = 0
  await haproxyOnEdgeNodes({ config: '', certificates: {} }, call)
  expect(sent).toEqual([compute!.id])
  await db.delete(nodes)
})

test("an OVN load balancer without a named address takes the next free one in the public range, past other load balancers'", async () => {
  await db.insert(nodes).values([
    { name: 'p1', roles: ['compute'] },
    { name: 'p2', roles: ['compute'] },
  ])
  env.CLOUDHATCH_OVN_PUBLIC_RANGE = '192.0.2.200/29'
  try {
    const { base, vpc, subnet } = await network('pool', '10.97.0.0/16')
    const group = (await call('POST', `${base}/target-groups`, { vpcId: vpc.id, name: 'tcp', protocol: 'tcp', port: 80 })).body
    const lb = (port: number) => ({ name: `lb-${port}`, type: 'network', subnetId: subnet.id, listeners: [{ protocol: 'tcp', port, targetGroupId: group.id }] })
    expect((await call('POST', `${base}/load-balancers`, lb(80))).body.address).toBe('192.0.2.201')
    expect((await call('POST', `${base}/load-balancers`, lb(81))).body.address).toBe('192.0.2.202')
    expect(await call('POST', `${base}/load-balancers`, { ...lb(82), type: 'application', listeners: [] })).toMatchObject({ status: 422 })
  } finally {
    env.CLOUDHATCH_OVN_PUBLIC_RANGE = undefined
    await db.delete(nodes)
  }
})
