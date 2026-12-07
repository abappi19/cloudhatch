import { afterAll } from 'vitest'
import { Elysia } from 'elysia'
import { db } from '@cloudhatch/db'
import { orgs, projects } from '@cloudhatch/db/schema/orgs.schema'
import { runOne } from '@cloudhatch/jobs'
import { dnsZoneJobs, dnsZonesFeature, powerdns } from '../index'
import type { RRSet } from '../services/powerdns.service'

// A fake PowerDNS HTTP API: the zone calls the feature makes, with zones in memory. A new zone gets a SOA
// and NS records for its name servers, as PowerDNS makes them.
export const zones = new Map<string, Map<string, RRSet>>()
const key = (r: RRSet) => `${r.name} ${r.type}`
const server = Bun.serve({
  port: 0,
  async fetch(req) {
    if (req.headers.get('x-api-key') !== 'test-key') return Response.json({ error: 'Unauthorized' }, { status: 401 })
    const path = new URL(req.url).pathname.replace('/api/v1/servers/localhost/zones', '')
    const name = decodeURIComponent(path.slice(1))
    const body = req.method === 'GET' || req.method === 'DELETE' ? undefined : await req.json()
    if (req.method === 'POST' && !name) {
      if (zones.has(body.name)) return Response.json({ error: 'Conflict' }, { status: 409 })
      const sets = new Map<string, RRSet>()
      sets.set(`${body.name} SOA`, {
        name: body.name,
        type: 'SOA',
        ttl: 3600,
        records: [{ content: 'ns1. hostmaster. 1 10800 3600 604800 3600', disabled: false }],
      })
      sets.set(`${body.name} NS`, { name: body.name, type: 'NS', ttl: 3600, records: body.nameservers.map((n: string) => ({ content: n, disabled: false })) })
      zones.set(body.name, sets)
      return Response.json({ id: body.name, name: body.name }, { status: 201 })
    }
    const zone = zones.get(name)
    if (!zone) return Response.json({ error: 'Could not find domain' }, { status: 404 })
    if (req.method === 'GET') return Response.json({ id: name, name, rrsets: [...zone.values()] })
    if (req.method === 'DELETE') {
      zones.delete(name)
      return new Response(null, { status: 204 })
    }
    for (const rrset of body.rrsets as RRSet[]) {
      if (rrset.changetype === 'DELETE') zone.delete(key(rrset))
      else zone.set(key(rrset), { name: rrset.name, type: rrset.type, ttl: rrset.ttl, records: rrset.records })
    }
    return new Response(null, { status: 204 })
  },
})
afterAll(() => server.stop(true))

const handlers = dnsZoneJobs(powerdns({ url: `http://localhost:${server.port}`, apiKey: 'test-key' }), ['ns1.cloud.example.'])
export const runJobs = async () => {
  while (await runOne(handlers, 'test'));
}

const app = new Elysia().use(dnsZonesFeature)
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

export async function project(name: string) {
  const [org] = await db
    .insert(orgs)
    .values({ name: `org-${name}` })
    .returning()
  return (await db.insert(projects).values({ orgId: org!.id, name }).returning())[0]!
}
