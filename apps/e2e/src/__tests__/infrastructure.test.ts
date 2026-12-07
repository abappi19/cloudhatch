import { expect, test } from 'vitest'
import { signedIn, startStack } from './stack'

const stack = await startStack()
const { inProject, waitFor } = await signedIn(stack)

test('a key pair, a VPC, a subnet and a security group; an instance in them with a volume, an elastic IP and a load balancer; then terminate', async () => {
  const key = (await inProject('POST', '/key-pairs', { name: 'deploy' })).body
  expect(key.privateKey).toContain('OPENSSH PRIVATE KEY')
  const vpc = (await inProject('POST', '/vpcs', { name: 'main', cidrBlock: '10.0.0.0/16' })).body
  const subnet = (await inProject('POST', `/vpcs/${vpc.id}/subnets`, { name: 'web', cidrBlock: '10.0.0.0/24' })).body
  await waitFor(`/vpcs/${vpc.id}/subnets/${subnet.id}`, (s) => s.status === 'available', 'the subnet')
  const group = (
    await inProject('POST', '/security-groups', { vpcId: vpc.id, name: 'web', ingress: [{ protocol: 'tcp', ports: '80', cidrBlock: '0.0.0.0/0' }] })
  ).body
  expect(group.id).toMatch(/^sg-/)

  const launched = await inProject('POST', '/instances', {
    name: 'web-1',
    instanceType: 't2.small',
    imageId: 'debian-12',
    kind: 'container',
    keyPairId: key.id,
    subnetId: subnet.id,
    securityGroupIds: [group.id],
  })
  expect(launched.status).toBe(202)
  const instance = await waitFor(`/instances/${launched.body.id}`, (i) => i.state === 'running' && i.privateIp, 'the instance to run')
  const eth0 = stack.incus.instances.get(instance.id)?.devices.eth0 as Record<string, string>
  expect(eth0['security.acls']).toBe(group.id)

  const volume = (await inProject('POST', '/volumes', { name: 'data', sizeGib: 10, format: 'filesystem', instanceId: instance.id })).body
  await waitFor(`/volumes/${volume.id}`, (v) => v.status === 'available', 'the volume')
  await inProject('POST', `/volumes/${volume.id}/attach`, { instanceId: instance.id })
  await waitFor(`/volumes/${volume.id}`, (v) => v.status === 'in-use', 'the volume to attach')

  const eip = (await inProject('POST', '/elastic-ips', { address: '203.0.113.10' })).body
  await inProject('PUT', `/elastic-ips/${eip.id}/association`, { subnetId: subnet.id, privateAddress: instance.privateIp, instanceId: instance.id })
  await waitFor(`/instances/${instance.id}`, (i) => i.publicIp === '203.0.113.10', 'the elastic IP on the instance')

  const targets = (
    await inProject('POST', '/target-groups', {
      vpcId: vpc.id,
      name: 'web',
      protocol: 'http',
      port: 80,
      targets: [{ address: instance.privateIp, instanceId: instance.id }],
    })
  ).body
  const lb = (
    await inProject('POST', '/load-balancers', {
      name: 'web',
      type: 'application',
      subnetId: subnet.id,
      address: '203.0.113.20',
      listeners: [{ protocol: 'http', port: 80, targetGroupId: targets.id }],
    })
  ).body
  await waitFor(`/load-balancers/${lb.id}`, (l) => l.status === 'available', 'the load balancer')

  // Terminating takes the instance out of Incus; its volume is detached first.
  await inProject('POST', `/volumes/${volume.id}/detach`)
  await waitFor(`/volumes/${volume.id}`, (v) => v.status === 'available', 'the volume to detach')
  await inProject('DELETE', `/elastic-ips/${eip.id}/association`)
  await inProject('DELETE', `/instances/${instance.id}`)
  await waitFor(`/instances/${instance.id}`, (i) => i.state === 'terminated', 'the instance to terminate')
  expect(stack.incus.instances.has(instance.id)).toBe(false)
})

test("terminating an instance frees its volume, elastic IP and security group, which can't be deleted while it runs", async () => {
  const vpc = (await inProject('POST', '/vpcs', { name: 'gone', cidrBlock: '10.1.0.0/16' })).body
  const subnet = (await inProject('POST', `/vpcs/${vpc.id}/subnets`, { name: 'web', cidrBlock: '10.1.0.0/24' })).body
  await waitFor(`/vpcs/${vpc.id}/subnets/${subnet.id}`, (s) => s.status === 'available', 'the subnet')
  const group = (await inProject('POST', '/security-groups', { vpcId: vpc.id, name: 'gone' })).body
  await waitFor(`/security-groups/${group.id}`, (g) => g.status === 'available', 'the security group')
  const launched = (
    await inProject('POST', '/instances', { name: 'gone-1', instanceType: 't2.small', imageId: 'debian-12', subnetId: subnet.id, securityGroupIds: [group.id] })
  ).body
  const instance = await waitFor(`/instances/${launched.id}`, (i) => i.state === 'running' && i.privateIp, 'the instance to run')
  const volume = (await inProject('POST', '/volumes', { name: 'gone-data', sizeGib: 1, format: 'filesystem', instanceId: instance.id })).body
  await waitFor(`/volumes/${volume.id}`, (v) => v.status === 'available', 'the volume')
  await inProject('POST', `/volumes/${volume.id}/attach`, { instanceId: instance.id })
  await waitFor(`/volumes/${volume.id}`, (v) => v.status === 'in-use', 'the volume to attach')
  const eip = (await inProject('POST', '/elastic-ips', { address: '203.0.113.11' })).body
  await inProject('PUT', `/elastic-ips/${eip.id}/association`, { subnetId: subnet.id, privateAddress: instance.privateIp, instanceId: instance.id })
  await waitFor(`/elastic-ips/${eip.id}`, (e) => e.status === 'associated', 'the elastic IP to associate')

  expect(await inProject('DELETE', `/security-groups/${group.id}`)).toMatchObject({ status: 409 }) // the instance uses it
  await inProject('DELETE', `/instances/${instance.id}`)
  await waitFor(`/volumes/${volume.id}`, (v) => v.status === 'available' && v.instanceId === null, 'the volume to be free')
  await waitFor(`/elastic-ips/${eip.id}`, (e) => e.status === 'allocated', 'the elastic IP to be free')
  expect(await inProject('DELETE', `/volumes/${volume.id}`)).toMatchObject({ status: 202 })
  expect(await inProject('DELETE', `/elastic-ips/${eip.id}`)).toMatchObject({ status: 204 })
  expect(await inProject('DELETE', `/security-groups/${group.id}`)).toMatchObject({ status: 202 })
  expect(await inProject('DELETE', `/vpcs/${vpc.id}/subnets/${subnet.id}`)).toMatchObject({ status: 202 })
})
