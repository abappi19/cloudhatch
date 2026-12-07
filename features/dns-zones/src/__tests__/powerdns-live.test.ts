import { Database } from 'bun:sqlite'
import { afterAll, describe, expect, test } from 'vitest'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Elysia } from 'elysia'
import { db } from '@cloudhatch/db'
import { orgs, projects } from '@cloudhatch/db/schema/orgs.schema'
import { runOne } from '@cloudhatch/jobs'
import { dnsZoneJobs, dnsZonesFeature, powerdns } from '..'

// Zones served for real: PowerDNS Authoritative (CLOUDHATCH_POWERDNS_BIN, its gsqlite3 backend in
// CLOUDHATCH_POWERDNS_MODULES and the backend's schema in CLOUDHATCH_POWERDNS_SCHEMA) run as this user with
// our vendor config on high ports, then answered with dig. Skipped without them.
const bin = process.env.CLOUDHATCH_POWERDNS_BIN
const modules = process.env.CLOUDHATCH_POWERDNS_MODULES
const schema = process.env.CLOUDHATCH_POWERDNS_SCHEMA
const enabled = [bin, modules, schema].every((p) => p && existsSync(p)) && Boolean(Bun.which('dig'))
const CONF = new URL('../../../../vendor/powerdns/4.7/pdns.conf', import.meta.url).pathname
const DNS_PORT = 18_353
const API_PORT = 18_381
const KEY = 'live-test-key'

const dig = (name: string, type: string) =>
  Bun.spawnSync(['dig', '@127.0.0.1', '-p', String(DNS_PORT), '+short', '+norecurse', name, type])
    .stdout.toString()
    .trim()
    .split('\n')
    .filter(Boolean)
    .toSorted()

describe.skipIf(!enabled)('zones on PowerDNS (set CLOUDHATCH_POWERDNS_BIN, CLOUDHATCH_POWERDNS_MODULES and CLOUDHATCH_POWERDNS_SCHEMA)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'cloudhatch-pdns-'))
  let server: ReturnType<typeof Bun.spawn> | undefined
  afterAll(async () => {
    server?.kill()
    await server?.exited
    rmSync(dir, { recursive: true, force: true })
  })

  test('a zone and each record type made through the API are answered by PowerDNS', { timeout: 60_000 }, async () => {
    const database = join(dir, 'powerdns.sqlite3')
    new Database(database, { create: true }).exec(readFileSync(schema!, 'utf8'))
    // Our vendor config, with this run's key, database, address and ports, as this user.
    const conf = readFileSync(CONF, 'utf8')
      .replace('API_KEY', KEY)
      .replace('/var/lib/cloudhatch/powerdns/powerdns.sqlite3', database)
      .replace('LISTEN_ADDRESS', '127.0.0.1')
      .replace('webserver-port=8081', `webserver-port=${API_PORT}`)
    await Bun.write(
      join(dir, 'pdns.conf'),
      `${conf}local-port=${DNS_PORT}\nmodule-dir=${modules}\nsocket-dir=${dir}\nguardian=no\ndaemon=no\ndisable-syslog=yes\n`,
    )
    server = Bun.spawn([bin!, `--config-dir=${dir}`], { stdout: 'ignore', stderr: 'ignore' })
    const url = `http://127.0.0.1:${API_PORT}`
    for (
      let i = 0;
      i < 100 &&
      !(await fetch(`${url}/api/v1/servers`, { headers: { 'x-api-key': KEY } }).then(
        (r) => r.ok,
        () => false,
      ));
      i++
    )
      await Bun.sleep(100)

    const handlers = dnsZoneJobs(powerdns({ url, apiKey: KEY }), ['ns1.cloud.example.'])
    const runJobs = async () => {
      while (await runOne(handlers, 'test'));
    }
    const [org] = await db.insert(orgs).values({ name: 'live' }).returning()
    const [project] = await db.insert(projects).values({ orgId: org!.id, name: 'web' }).returning()
    const app = new Elysia().use(dnsZonesFeature)
    const call = async (method: string, path: string, body?: unknown) => {
      const res = await app.handle(
        new Request(`http://localhost/v1/projects/${project!.id}/dns-zones${path}`, {
          method,
          headers: { authorization: 'Bearer test-admin-token', 'content-type': 'application/json' },
          body: body === undefined ? undefined : JSON.stringify(body),
        }),
      )
      return { status: res.status, body: await res.json().catch(() => undefined) }
    }

    const zone = (await call('POST', '', { name: 'live.example' })).body
    await runJobs()
    expect((await call('GET', `/${zone.id}`)).body.status).toBe('available')
    const records = [
      { name: 'www', type: 'A', values: ['192.0.2.10', '192.0.2.11'] },
      { name: 'www', type: 'AAAA', values: ['2001:db8::10'] },
      { name: 'blog', type: 'CNAME', values: ['www.live.example'] },
      { name: '@', type: 'MX', values: ['10 mail.live.example'] },
      { name: '@', type: 'TXT', values: ['v=spf1 -all'] },
      { name: '_sip._tcp', type: 'SRV', values: ['10 5 5060 sip.live.example'] },
      { name: '@', type: 'CAA', values: ['0 issue "letsencrypt.org"'] },
    ]
    for (const record of records) expect((await call('POST', `/${zone.id}/records`, record)).status).toBe(202)
    await runJobs()

    expect(dig('live.example', 'SOA')).toHaveLength(1)
    expect(dig('live.example', 'NS')).toEqual(['ns1.cloud.example.'])
    expect(dig('www.live.example', 'A')).toEqual(['192.0.2.10', '192.0.2.11'])
    expect(dig('www.live.example', 'AAAA')).toEqual(['2001:db8::10'])
    expect(dig('blog.live.example', 'CNAME')).toEqual(['www.live.example.'])
    expect(dig('live.example', 'MX')).toEqual(['10 mail.live.example.'])
    expect(dig('live.example', 'TXT')).toEqual(['"v=spf1 -all"'])
    expect(dig('_sip._tcp.live.example', 'SRV')).toEqual(['10 5 5060 sip.live.example.'])
    expect(dig('live.example', 'CAA')).toEqual(['0 issue "letsencrypt.org"'])

    // A change and a delete reach PowerDNS too.
    const www = (await call('GET', `/${zone.id}/records`)).body.find((r: { name: string; type: string }) => r.name === 'www' && r.type === 'A')
    await call('PUT', `/${zone.id}/records/${www.id}`, { values: ['192.0.2.20'] })
    await runJobs()
    expect(dig('www.live.example', 'A')).toEqual(['192.0.2.20'])
    await call('DELETE', `/${zone.id}`)
    await runJobs()
    expect(dig('www.live.example', 'A')).toEqual([])
  })
})
