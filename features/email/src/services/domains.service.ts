import { generateKeyPairSync, randomBytes } from 'node:crypto'
import { and, eq } from 'drizzle-orm'
import type { Principal } from '@cloudhatch/core/middlewares/guard'
import { db } from '@cloudhatch/db'
import { createRecord, listZones } from '@cloudhatch/feature-dns-zones'
import { record, seal } from '@cloudhatch/feature-iam'
import { enqueue } from '@cloudhatch/jobs'
import { DKIM_SELECTOR } from '../consts/email.const'
import { type EmailDomain, emailDomains } from '../db/email.schema'
import { domainRecords } from '../utils/records.util'

const shown = ({ dkimPrivateKey: _, ...domain }: EmailDomain) => ({ ...domain, records: domainRecords(domain) })

export const listDomains = async (projectId: string) =>
  (await db.select().from(emailDomains).where(eq(emailDomains.projectId, projectId)).orderBy(emailDomains.name)).map(shown)

export async function getDomain(projectId: string, id: string) {
  const domain = await db
    .select()
    .from(emailDomains)
    .where(and(eq(emailDomains.projectId, projectId), eq(emailDomains.id, id)))
    .get()
  return domain && shown(domain)
}

// When the project serves the domain from one of its DNS zones, the required records go in it at once.
// A record already there (409) is left as it is.
async function addToZone(projectId: string, domain: EmailDomain, actor: string) {
  const name = domain.name
  const zone = (await listZones(projectId)).find((z) => z.status !== 'deleting' && (name === z.name || name.endsWith(`.${z.name}`)))
  if (!zone) return false
  for (const r of domainRecords(domain).filter((r) => r.required)) {
    const relative = r.name === zone.name ? '@' : r.name.slice(0, -(zone.name.length + 1))
    await createRecord(projectId, zone.id, { name: relative, type: r.type, values: [r.value] }, actor).catch(() => undefined)
  }
  return true
}

/** Adds a sending domain with a new DKIM key and starts checking its DNS. Returns 'taken' when the project has it. */
export async function createDomain(projectId: string, name: string, principal: Principal) {
  const existing = await db
    .select({ id: emailDomains.id })
    .from(emailDomains)
    .where(and(eq(emailDomains.projectId, projectId), eq(emailDomains.name, name)))
    .get()
  if (existing) return 'taken'
  const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
  const [domain] = await db
    .insert(emailDomains)
    .values({
      projectId,
      name,
      verificationToken: `cloudhatch-verification=${randomBytes(16).toString('hex')}`,
      dkimSelector: DKIM_SELECTOR,
      dkimPublicKey: publicKey.export({ type: 'spki', format: 'der' }).toString('base64'),
      dkimPrivateKey: seal(privateKey.export({ type: 'pkcs8', format: 'pem' }).toString()),
    })
    .returning()
  const inZone = await addToZone(projectId, domain!, principal.id)
  await enqueue({ kind: 'email.domain.verify', resourceType: 'email-domain', resourceId: domain!.id, projectId, actor: principal.id })
  await record(principal, {
    projectId,
    resourceType: 'email-domain',
    resourceId: domain!.id,
    action: 'email-domain.create',
    message: inZone ? 'DNS records added to the zone' : undefined,
  })
  return shown(domain!)
}

export async function deleteDomain(projectId: string, id: string, principal: Principal) {
  const [gone] = await db
    .delete(emailDomains)
    .where(and(eq(emailDomains.projectId, projectId), eq(emailDomains.id, id)))
    .returning()
  if (gone) await record(principal, { projectId, resourceType: 'email-domain', resourceId: id, action: 'email-domain.delete' })
  return gone
}
