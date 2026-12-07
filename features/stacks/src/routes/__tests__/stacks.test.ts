import { afterEach, expect, test, vi } from 'vitest'
import { db } from '@cloudhatch/db'
import { jobs } from '@cloudhatch/db/schema/jobs.schema'
import { orgs, projects } from '@cloudhatch/db/schema/orgs.schema'
import { runOne } from '@cloudhatch/jobs'
import { stackHandlers, stacksFeature } from '../..'
import { cloud } from './fake-types'

const [org] = await db.insert(orgs).values({ name: 'acme' }).returning()
const [project] = await db.insert(projects).values({ orgId: org!.id, name: 'web' }).returning()
const call = (method: string, path: string, body?: unknown) =>
  stacksFeature.handle(
    new Request(`http://localhost/v1/projects/${project!.id}/stacks${path}`, {
      method,
      headers: { authorization: 'Bearer test-admin-token', 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
  )
afterEach(() => vi.useRealTimers())

/** Runs the stack jobs until none is left, skipping their waits. */
async function settle() {
  for (let i = 0; i < 500; i++) {
    await db.update(jobs).set({ runAt: new Date(0) })
    if (!(await runOne(stackHandlers, 'test'))) return
  }
  throw new Error('The stack jobs never finished')
}

const template = ({ instanceType = 'small', withVm = true, vmName = 'web-1', badRef = false } = {}) => `
parameters:
  cidrBlock: { type: string, default: 10.0.0.0/16 }
resources:
  net: { type: test::network::vpc, properties: { name: main, cidrBlock: '\${param:cidrBlock}' } }
  sub: { type: test::network::subnet, properties: { name: a, vpcId: '\${ref:net}', cidrBlock: 10.0.1.0/24 } }
  web: { type: test::network::security-group, properties: { name: web, vpcId: '\${ref:${badRef ? 'nope' : 'net'}}', ports: [22, 443] } }
  key: { type: test::compute::key-pair, properties: { name: me, publicKey: ssh-ed25519 AAAA } }
${
  withVm
    ? `  vm:
    type: test::compute::instance
    properties: { name: ${vmName}, subnetId: '\${ref:sub}', securityGroupIds: ['\${ref:web}'], keyPairId: '\${ref:key}', instanceType: ${instanceType} }`
    : ''
}
outputs:
  ip: '\${attr:${withVm ? 'vm' : 'key'}.${withVm ? 'privateIp' : 'id'}}'
`
const apply = async (name: string, text: string) => {
  const res = await call('PUT', `/${name}`, { template: text })
  await settle()
  return res
}
const actions = async (name: string, text: string) =>
  Object.fromEntries(
    ((await (await call('POST', `/${name}/plan`, { template: text })).json()).changes as { name: string; action: string }[]).map((c) => [c.name, c.action]),
  )
const stack = async (name: string) => (await call('GET', `/${name}`)).json()

test('applies a template: a VPC, subnet, security group, key pair and instance, in dependency order', async () => {
  expect(await actions('app', template())).toEqual({ net: 'create', sub: 'create', web: 'create', key: 'create', vm: 'create' })
  expect((await apply('app', template())).status).toBe(202)
  const s = await stack('app')
  expect(s).toMatchObject({ status: 'applied', outputs: { ip: '10.0.1.5' } })
  const ids = Object.fromEntries(s.resources.map((r: { name: string; physicalId: string }) => [r.name, r.physicalId]))
  expect(cloud.get(ids.vm)!.input).toEqual({ name: 'web-1', subnetId: ids.sub, securityGroupIds: [ids.web], keyPairId: ids.key, instanceType: 'small' })
  expect(cloud.get(ids.sub)!.input.vpcId).toBe(ids.net)
})

test('a changed property is an update, and everything else is left alone', async () => {
  expect(await actions('app', template({ instanceType: 'large' }))).toEqual({ net: 'no-op', sub: 'no-op', web: 'no-op', key: 'no-op', vm: 'update' })
  await apply('app', template({ instanceType: 'large' }))
  const vm = (await stack('app')).resources.find((r: { name: string }) => r.name === 'vm')
  expect(cloud.get(vm.physicalId)!.input.instanceType).toBe('large')
  // A property that can't change in place replaces the resource, and what refers to it.
  expect(await actions('app', template({ instanceType: 'large' }).replace('10.0.1.0/24', '10.0.2.0/24'))).toMatchObject({ sub: 'replace', vm: 'replace' })
})

test('a replacement with a new name is made before the old one goes, so a failed apply keeps the old one', async () => {
  const plan = async (text: string) => (await (await call('POST', '/app/plan', { template: text })).json()).changes as { name: string; deleteFirst?: string }[]
  const ids = async () => Object.fromEntries((await stack('app')).resources.map((r: { name: string; physicalId: string }) => [r.name, r.physicalId]))
  const renamed = (vmName = 'web-1') =>
    template({ instanceType: 'large', vmName }).replace('name: a, vpcId', 'name: b, vpcId').replace('10.0.1.0/24', '10.0.2.0/24')
  // Same name: the old subnet has to go first, and the plan says why.
  expect((await plan(template({ instanceType: 'large' }).replace('10.0.1.0/24', '10.0.2.0/24'))).find((c) => c.name === 'sub')!.deleteFirst).toBe(
    'its name stays the same, so the old one is deleted first',
  )
  expect((await plan(renamed())).find((c) => c.name === 'sub')!.deleteFirst).toBeUndefined()

  const before = await ids()
  await apply('app', renamed('boom'))
  expect(await stack('app')).toMatchObject({ status: 'rolled-back' })
  expect(await ids()).toEqual(before)
  expect(cloud.has(before.sub) && cloud.has(before.vm)).toBe(true)

  await apply('app', renamed())
  const after = await ids()
  expect((await stack('app')).status).toBe('applied')
  expect(after.sub).not.toBe(before.sub)
  expect(cloud.has(before.sub)).toBe(false)
  expect(cloud.get(after.sub)!.input.name).toBe('b')
  expect(cloud.get(after.vm)!.input.subnetId).toBe(after.sub)
})

test('drift shows a resource changed outside the stack', async () => {
  const vm = (await stack('app')).resources.find((r: { name: string }) => r.name === 'vm')
  cloud.get(vm.physicalId)!.input.instanceType = 'xlarge'
  expect(await (await call('GET', '/app/drift')).json()).toContainEqual({
    name: 'vm',
    type: 'test::compute::instance',
    id: vm.physicalId,
    status: 'modified',
    differences: ['instanceType'],
  })
})

test('removing a resource from the template deletes it', async () => {
  const before = (await stack('app')).resources.find((r: { name: string }) => r.name === 'vm').physicalId
  expect(await actions('app', template({ withVm: false }))).toMatchObject({ vm: 'delete' })
  await apply('app', template({ withVm: false }))
  expect(cloud.has(before)).toBe(false)
  expect((await stack('app')).resources.map((r: { name: string }) => r.name).sort()).toEqual(['key', 'net', 'sub', 'web'])
})

test('a bad reference, a cycle or a bad property is refused before anything changes', async () => {
  const bad = await call('PUT', '/broken', { template: template({ badRef: true }) })
  expect(bad.status).toBe(400)
  expect((await bad.json()).problems).toEqual(['resources.web: ${ref:nope} names no resource'])
  const cycle =
    'resources:\n  a: { type: test::network::vpc, properties: { name: "${ref:b}", cidrBlock: x } }\n  b: { type: test::network::vpc, properties: { name: "${ref:a}", cidrBlock: x } }'
  expect((await (await call('POST', '/broken/plan', { template: cycle })).json()).problems).toEqual(['The resources refer to each other in a cycle: a → b → a'])
  const attr = template().replace('${attr:vm.privateIp}', '${attr:vm.publicIp}')
  expect((await (await call('POST', '/broken/plan', { template: attr })).json()).problems[0]).toContain('test::compute::instance has no attribute publicIp')
  const type = template().replace('instanceType: small', 'instanceType: 3')
  expect((await (await call('POST', '/broken/plan', { template: type })).json()).problems).toEqual([
    'resources.vm.properties.instanceType: Invalid input: expected string, received number',
  ])
  expect((await call('GET', '/broken')).status).toBe(404)
})

test('a failed step rolls back what the apply made', async () => {
  const before = cloud.size
  await apply('failing', template({ vmName: 'boom' }))
  expect(await stack('failing')).toMatchObject({ status: 'rolled-back', statusReason: 'create vm: The project is over its quota.', resources: [] })
  expect(cloud.size).toBe(before)
})

test('deleting a stack deletes its resources, dependents first, then the stack', async () => {
  const ids = (await stack('app')).resources.map((r: { physicalId: string }) => r.physicalId)
  expect((await call('DELETE', '/app')).status).toBe(202)
  await settle()
  for (const id of ids) expect(cloud.has(id)).toBe(false)
  expect((await call('GET', '/app')).status).toBe(404)
  expect((await (await call('GET', '')).json()).map((s: { name: string }) => s.name)).toEqual(['failing'])
})
