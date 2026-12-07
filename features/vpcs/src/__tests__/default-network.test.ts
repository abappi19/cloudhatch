import { expect, test } from 'vitest'
import { and, eq } from 'drizzle-orm'
import { db } from '@cloudhatch/db'
import { ensureDefaultNetwork, networkReady } from '../index'
import { securityGroups } from '../db/security-groups.schema'
import { subnets, vpcs } from '../db/vpcs.schema'
import { call, fakeIncus, project, runJobs } from './fixtures'

const { fake, client } = fakeIncus('default-network')

test('the default network is made once, with SSH and ping let in, and reused', async () => {
  const p = await project('default-a')
  const first = await ensureDefaultNetwork(p.id, 'admin')
  expect(await networkReady(p.id, first.subnetId, [first.securityGroupId])).toBe(false) // still pending
  await runJobs(client)
  expect(await networkReady(p.id, first.subnetId, [first.securityGroupId])).toBe(true)

  expect(await ensureDefaultNetwork(p.id, 'admin')).toEqual(first)
  expect((await call('GET', `/v1/projects/${p.id}/vpcs`)).body).toHaveLength(1)
  const group = (await call('GET', `/v1/projects/${p.id}/security-groups/${first.securityGroupId}`)).body
  expect(group.ingress).toMatchObject([{ protocol: 'tcp', ports: '22', cidrBlock: '0.0.0.0/0' }, { protocol: 'icmp' }, { protocol: 'all' }])
  expect(group.egress).toEqual([{ protocol: 'all', cidrBlock: '0.0.0.0/0' }])
  expect(fake.acls.get(first.securityGroupId)).toMatchObject({
    ingress: [{ destination_port: '22' }, { protocol: 'icmp4' }, { source: expect.stringMatching(/^10\.2\d\d\.0\.0\/24$/) }],
  })
})

test('parallel first launches make one network, and each project gets its own free block', async () => {
  const [a, b] = await Promise.all([project('default-b'), project('default-c')])
  const made = await Promise.all([
    ensureDefaultNetwork(a.id, 'admin'),
    ensureDefaultNetwork(a.id, 'admin'),
    ensureDefaultNetwork(a.id, 'admin'),
    ensureDefaultNetwork(b.id, 'admin'),
  ])
  expect(made[0]).toEqual(made[1])
  expect(made[1]).toEqual(made[2])
  expect(await db.select().from(vpcs).where(eq(vpcs.projectId, a.id))).toHaveLength(1)
  expect(await db.select().from(subnets).where(eq(subnets.projectId, a.id))).toHaveLength(1)
  expect(
    await db
      .select()
      .from(securityGroups)
      .where(and(eq(securityGroups.projectId, a.id))),
  ).toHaveLength(1)
  const blocks = await db.select({ cidrBlock: subnets.cidrBlock }).from(subnets).where(eq(subnets.projectId, b.id))
  expect(blocks).toHaveLength(1)
  expect(blocks[0]!.cidrBlock).not.toBe((await db.select({ cidrBlock: subnets.cidrBlock }).from(subnets).where(eq(subnets.projectId, a.id)))[0]!.cidrBlock)
})
