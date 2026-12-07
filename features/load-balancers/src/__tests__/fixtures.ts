import { afterAll } from 'vitest'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Elysia } from 'elysia'
import { db } from '@cloudhatch/db'
import { orgs, projects } from '@cloudhatch/db/schema/orgs.schema'
import { startFakeIncus } from '@cloudhatch/fake-incus'
import { vpcJobs, vpcsFeature } from '@cloudhatch/feature-vpcs'
import { incus } from '@cloudhatch/incus'
import { runOne } from '@cloudhatch/jobs'
import { applyEdgeConfig, loadBalancerJobs, loadBalancersFeature } from '../index'

const socket = join(tmpdir(), `cloudhatch-load-balancers-${process.pid}.sock`)
export const fake = startFakeIncus(socket)
afterAll(() => fake.stop())
const client = incus({ socket })

/** What the jobs last sent the edge nodes' HAProxy. */
export const edge = { config: '', certificates: {} as Record<string, string> }
const handlers = {
  ...vpcJobs(client),
  ...loadBalancerJobs({
    incus: client,
    applyEdge: () =>
      applyEdgeConfig(async (files) => {
        Object.assign(edge, files)
      }),
  }),
}

/** Runs every due job to the end. */
export const runJobs = async () => {
  while (await runOne(handlers, 'test'));
}

const app = new Elysia().use(vpcsFeature).use(loadBalancersFeature)

/** Calls the API as the admin. */
export async function call(method: string, path: string, body?: unknown) {
  const res = await app.handle(
    new Request(`http://localhost${path}`, {
      method,
      headers: { authorization: 'Bearer test-admin-token', ...(body ? { 'content-type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    }),
  )
  const text = await res.text()
  return { status: res.status, body: text && res.headers.get('content-type')?.includes('json') ? JSON.parse(text) : text }
}

/** A project with a VPC and an available subnet in it. */
export async function network(name: string, cidrBlock: string) {
  const [org] = await db
    .insert(orgs)
    .values({ name: `org-${name}` })
    .returning()
  const [project] = await db.insert(projects).values({ orgId: org!.id, name }).returning()
  const base = `/v1/projects/${project!.id}`
  const vpc = (await call('POST', `${base}/vpcs`, { name, cidrBlock })).body
  const subnet = (await call('POST', `${base}/vpcs/${vpc.id}/subnets`, { name: 'lb', cidrBlock: cidrBlock.replace(/\.0\/16$/, '.0/24') })).body
  await runJobs()
  return { base, project: project!, vpc, subnet }
}
