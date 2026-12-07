import { expect, test } from 'vitest'
import { quotaUse, signedIn, startStack, until } from './stack'

const stack = await startStack()
const { api, project, inProject, waitFor } = await signedIn(stack)

test("deleting a project removes what's in it and gives back its quota", async () => {
  await inProject('POST', '/key-pairs', { name: 'deploy' })
  const vpc = (await inProject('POST', '/vpcs', { name: 'main', cidrBlock: '10.0.0.0/16' })).body
  const subnet = (await inProject('POST', `/vpcs/${vpc.id}/subnets`, { name: 'web', cidrBlock: '10.0.0.0/24' })).body
  await waitFor(`/vpcs/${vpc.id}/subnets/${subnet.id}`, (s) => s.status === 'available', 'the subnet')
  const launched = (
    await inProject('POST', '/instances', { name: 'web-1', instanceType: 't2.small', imageId: 'debian-12', kind: 'container', subnetId: subnet.id })
  ).body
  await waitFor(`/instances/${launched.id}`, (i) => i.state === 'running', 'the instance to run')
  const volume = (await inProject('POST', '/volumes', { name: 'data', sizeGib: 10 })).body
  await waitFor(`/volumes/${volume.id}`, (v) => v.status === 'available', 'the volume')
  expect(quotaUse(stack, project.id)).toMatchObject({ instances: 1, vcpus: 1, memoryMb: 2048, diskGb: 30 })

  expect((await api('DELETE', `/v1/projects/${project.id}`)).status).toBeLessThan(300)
  expect((await inProject('GET', '')).status).toBe(404)
  await until(() => !stack.incus.instances.has(launched.id), 'the instance to leave Incus')
  await until(() => Object.values(quotaUse(stack, project.id)).every((used) => used === 0), 'the quotas to return to zero')
})
