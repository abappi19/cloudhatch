import { eq } from 'drizzle-orm'
import { db } from '@cloudhatch/db'
import type { Handlers } from '@cloudhatch/jobs'
import type { RecordType } from '../../consts/dns.const'
import { dnsRecords, dnsZones } from '../../db/dns-zones.schema'
import { checkRecord, fqdn } from '../../utils/records.util'
import type { PowerDns, RRSet } from '../powerdns.service'

const key = (r: { name: string; type: string }) => `${r.name} ${r.type}`

/**
 * The DNS jobs. `dns-zone.sync` makes the zone in PowerDNS if it is missing, then replaces every record set
 * the rows have and deletes the ones they don't, leaving PowerDNS's SOA and the apex NS (the cluster's name
 * servers) alone. Safe to run twice; every change to a zone queues one.
 */
export const dnsZoneJobs = (pdns: PowerDns, nameservers: string[]): Handlers => ({
  async 'dns-zone.sync'(job) {
    const [zone] = await db.select().from(dnsZones).where(eq(dnsZones.id, job.resourceId))
    if (!zone || zone.status === 'deleting') return { done: true }
    const live = (await pdns.get(zone.name)) ?? (await pdns.create(zone.name, nameservers), await pdns.get(zone.name))!
    const rows = await db.select().from(dnsRecords).where(eq(dnsRecords.zoneId, zone.id))
    const wanted: RRSet[] = rows.map((r) => ({
      name: fqdn(r.name, zone.name)!,
      type: r.type,
      ttl: r.ttl,
      changetype: 'REPLACE',
      records: (checkRecord(r.type as RecordType, r.name, r.values) as string[]).map((content) => ({ content, disabled: false })),
    }))
    const keep = new Set(wanted.map(key))
    const apex = `${zone.name}.`
    const stale = live.rrsets
      .filter((r) => r.type !== 'SOA' && !(r.type === 'NS' && r.name === apex) && !keep.has(key(r)))
      .map((r) => ({ name: r.name, type: r.type, changetype: 'DELETE' as const }))
    if (wanted.length || stale.length) await pdns.patch(zone.name, [...stale, ...wanted])
    await db.update(dnsZones).set({ status: 'available' }).where(eq(dnsZones.id, zone.id))
    return { done: true }
  },
  async 'dns-zone.delete'(job) {
    const [zone] = await db.select().from(dnsZones).where(eq(dnsZones.id, job.resourceId))
    if (!zone) return { done: true }
    await pdns.delete(zone.name)
    await db.delete(dnsZones).where(eq(dnsZones.id, zone.id))
    return { done: true }
  },
})
