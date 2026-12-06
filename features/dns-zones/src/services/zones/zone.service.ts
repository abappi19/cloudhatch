import { and, eq } from 'drizzle-orm'
import { status } from 'elysia'
import { db } from '@cloudhatch/db'
import { enqueue } from '@cloudhatch/jobs'
import { dnsZones } from '../../db/dns-zones.schema'
import { checkZoneName } from '../../utils/records.util'

export const listZones = (projectId: string) => db.select().from(dnsZones).where(eq(dnsZones.projectId, projectId))

export async function getZone(projectId: string, id: string) {
  const [zone] = await db
    .select()
    .from(dnsZones)
    .where(and(eq(dnsZones.projectId, projectId), eq(dnsZones.id, id)))
  if (!zone) throw status(404, 'DNS zone not found')
  return zone
}

/** Queues the job that makes PowerDNS's copy of the zone match its rows. */
export const syncZone = (projectId: string, zoneId: string, actor: string) =>
  enqueue({ kind: 'dns-zone.sync', resourceType: 'dns-zone', resourceId: zoneId, projectId, actor })

export async function createZone(projectId: string, name: string, actor: string) {
  const problem = checkZoneName(name)
  if (problem) throw status(400, problem)
  const [taken] = await db.select({ id: dnsZones.id }).from(dnsZones).where(eq(dnsZones.name, name))
  if (taken) throw status(409, `${name} is served by this cluster already.`)
  const [zone] = await db.insert(dnsZones).values({ projectId, name }).returning()
  await syncZone(projectId, zone!.id, actor)
  return zone!
}

export async function deleteZone(projectId: string, id: string, actor: string) {
  await getZone(projectId, id)
  const [zone] = await db.update(dnsZones).set({ status: 'deleting' }).where(eq(dnsZones.id, id)).returning()
  await enqueue({ kind: 'dns-zone.delete', resourceType: 'dns-zone', resourceId: id, projectId, actor })
  return zone!
}

/** Whether the project serves `hostname` from one of its zones: the zone's name itself, or a name under it. */
export async function ownsZone(projectId: string, hostname: string) {
  const name = hostname.toLowerCase().replace(/\.$/, '')
  return (await listZones(projectId)).some((z) => z.status !== 'deleting' && (name === z.name || name.endsWith(`.${z.name}`)))
}
