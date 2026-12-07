import { expect, test } from 'vitest'
import { ownsZone } from '../index'
import { deleteProjectZones } from '../services/project-cleanup.service'
import { call, project, runJobs, zones } from './fixtures'

const contents = (zone: string, key: string) =>
  zones
    .get(zone)
    ?.get(key)
    ?.records?.map((r) => r.content)

test('a zone and its record sets go to PowerDNS, and follow every change', async () => {
  const p = await project('dns-a')
  const base = `/v1/projects/${p.id}/dns-zones`
  expect(await call('POST', base, { name: 'Example.com' })).toMatchObject({ status: 400 })
  const zone = await call('POST', base, { name: 'example.com' })
  expect(zone).toMatchObject({ status: 202, body: { status: 'pending' } })
  expect(await call('POST', base, { name: 'example.com' })).toMatchObject({ status: 409 })
  await runJobs()
  expect((await call('GET', `${base}/${zone.body.id}`)).body.status).toBe('available')
  expect(contents('example.com.', 'example.com. NS')).toEqual(['ns1.cloud.example.'])

  const records = `${base}/${zone.body.id}/records`
  const www = (await call('POST', records, { name: 'www', type: 'A', values: ['192.0.2.1'] })).body
  await call('POST', records, { name: '@', type: 'MX', values: ['10 mail.example.com'] })
  await call('POST', records, { name: '@', type: 'TXT', ttl: 60, values: ['v=spf1 -all'] })
  expect(await call('POST', records, { name: 'www', type: 'CNAME', values: ['other.example.net'] })).toMatchObject({ status: 409 })
  expect(await call('POST', records, { name: 'www', type: 'A', values: ['192.0.2.9'] })).toMatchObject({ status: 409 })
  expect(await call('POST', records, { name: '@', type: 'NS', values: ['ns.example.net'] })).toMatchObject({ status: 400 })
  expect(await call('POST', records, { name: 'bad name', type: 'A', values: ['192.0.2.1'] })).toMatchObject({ status: 400 })
  expect(await call('POST', records, { name: 'v6', type: 'AAAA', values: ['192.0.2.1'] })).toMatchObject({ status: 400 })
  await runJobs()
  expect(contents('example.com.', 'www.example.com. A')).toEqual(['192.0.2.1'])
  expect(contents('example.com.', 'example.com. MX')).toEqual(['10 mail.example.com.'])
  expect(zones.get('example.com.')?.get('example.com. TXT')).toMatchObject({ ttl: 60, records: [{ content: '"v=spf1 -all"' }] })

  await call('PUT', `${records}/${www.id}`, { values: ['192.0.2.2', '192.0.2.3'] })
  await runJobs()
  expect(contents('example.com.', 'www.example.com. A')).toEqual(['192.0.2.2', '192.0.2.3'])
  await call('DELETE', `${records}/${www.id}`)
  await runJobs()
  expect(zones.get('example.com.')?.has('www.example.com. A')).toBe(false)
  expect(zones.get('example.com.')?.has('example.com. SOA')).toBe(true)

  expect(await call('DELETE', `${base}/${zone.body.id}`)).toMatchObject({ status: 202 })
  await runJobs()
  expect(zones.has('example.com.')).toBe(false)
  expect((await call('GET', base)).body).toEqual([])
})

test('deleting a project deletes its zones, and can run twice', async () => {
  const p = await project('dns-b')
  await call('POST', `/v1/projects/${p.id}/dns-zones`, { name: 'gone.example' })
  await runJobs()
  await deleteProjectZones(p.id)
  await deleteProjectZones(p.id)
  await runJobs()
  expect(zones.has('gone.example.')).toBe(false)
  expect((await call('GET', `/v1/projects/${p.id}/dns-zones`)).body).toEqual([])
})

test('ownsZone: the zone and the names under it, for its project only', async () => {
  const p = await project('dns-c')
  const other = await project('dns-d')
  await call('POST', `/v1/projects/${p.id}/dns-zones`, { name: 'mine.example' })
  expect(await ownsZone(p.id, 'mine.example')).toBe(true)
  expect(await ownsZone(p.id, 'WWW.mine.example.')).toBe(true)
  expect(await ownsZone(p.id, 'notmine.example')).toBe(false)
  expect(await ownsZone(other.id, 'www.mine.example')).toBe(false)
})
