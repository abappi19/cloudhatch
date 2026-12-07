import { and, eq } from 'drizzle-orm'
import { status } from 'elysia'
import { db } from '@cloudhatch/db'
import { DEFAULT_TTL, type RecordType } from '../../consts/dns.const'
import { dnsRecords } from '../../db/dns-zones.schema'
import { checkRecord, fqdn } from '../../utils/records.util'
import { getZone, syncZone } from './zone.service'

type RecordInput = { name: string; type: RecordType; ttl?: number; values: string[] }

export const listRecords = async (projectId: string, zoneId: string) => {
  await getZone(projectId, zoneId)
  return db.select().from(dnsRecords).where(eq(dnsRecords.zoneId, zoneId))
}

export async function getRecord(projectId: string, zoneId: string, id: string) {
  await getZone(projectId, zoneId)
  const [record] = await db
    .select()
    .from(dnsRecords)
    .where(and(eq(dnsRecords.zoneId, zoneId), eq(dnsRecords.id, id)))
  if (!record) throw status(404, 'Record not found')
  return record
}

/** Checks the record against its zone and the zone's other records: a CNAME stands alone at its name. */
async function check(zone: { id: string; name: string }, { name, type, values }: RecordInput, id?: string) {
  if (!fqdn(name, zone.name)) throw status(400, `${name} is not a name in ${zone.name}: use @ for the zone itself, or labels such as www.`)
  if (type === 'NS' && name === '@') throw status(400, "The zone's own NS records are the cluster's name servers.")
  const result = checkRecord(type, name, values)
  if (typeof result === 'string') throw status(400, result)
  const same = (
    await db
      .select()
      .from(dnsRecords)
      .where(and(eq(dnsRecords.zoneId, zone.id), eq(dnsRecords.name, name)))
  ).filter((r) => r.id !== id)
  if (same.some((r) => r.type === type)) throw status(409, `${name} has ${type} records already; change that record set.`)
  if (same.length && (type === 'CNAME' || same.some((r) => r.type === 'CNAME'))) throw status(409, `A CNAME can't share ${name} with other records.`)
}

export async function createRecord(projectId: string, zoneId: string, input: RecordInput, actor: string) {
  const zone = await getZone(projectId, zoneId)
  await check(zone, input)
  const [record] = await db
    .insert(dnsRecords)
    .values({ zoneId, ...input, ttl: input.ttl ?? DEFAULT_TTL })
    .returning()
  await syncZone(projectId, zoneId, actor)
  return record!
}

/** Replaces a record set's TTL and values (its name and type stay). */
export async function updateRecord(projectId: string, zoneId: string, id: string, { ttl, values }: { ttl?: number; values: string[] }, actor: string) {
  const record = await getRecord(projectId, zoneId, id)
  await check(await getZone(projectId, zoneId), { name: record.name, type: record.type as RecordType, values }, id)
  const [saved] = await db
    .update(dnsRecords)
    .set({ ttl: ttl ?? record.ttl, values })
    .where(eq(dnsRecords.id, id))
    .returning()
  await syncZone(projectId, zoneId, actor)
  return saved!
}

export async function deleteRecord(projectId: string, zoneId: string, id: string, actor: string) {
  await getRecord(projectId, zoneId, id)
  await db.delete(dnsRecords).where(eq(dnsRecords.id, id))
  await syncZone(projectId, zoneId, actor)
}
