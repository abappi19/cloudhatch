import { and, eq, ne } from 'drizzle-orm'
import { db } from '@cloudhatch/db'
import { enqueue } from '@cloudhatch/jobs'
import { dnsZones } from '../db/dns-zones.schema'

/** A deleted project's zones (`onProjectDelete`): queues each one's delete. Safe to run twice. */
export async function deleteProjectZones(projectId: string) {
  const zones = await db
    .update(dnsZones)
    .set({ status: 'deleting' })
    .where(and(eq(dnsZones.projectId, projectId), ne(dnsZones.status, 'deleting')))
    .returning({ id: dnsZones.id })
  for (const { id } of zones) await enqueue({ kind: 'dns-zone.delete', resourceType: 'dns-zone', resourceId: id, projectId, actor: 'system' })
}
