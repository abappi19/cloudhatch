import { eq } from 'drizzle-orm'
import { status } from 'elysia'
import { db } from '@cloudhatch/db'
import { verifyRecord } from '../consts/sites.const'
import { sites } from '../db/sites.schema'
import { deps } from './deps.service'
import { findSite, queueSiteJob } from './sites.service'

/**
 * Checks that the hostname is the project's: it is in one of the project's DNS zones in cloudhatch, or its
 * `_cloudhatch-verify` TXT record holds the site's token. Then gets its certificate and serves it.
 */
export async function verifySite(projectId: string, id: string, actor: string) {
  const site = await findSite(projectId, id)
  if (site.verifiedAt) return { verified: true }
  const record = verifyRecord(site.hostname, site.verifyToken)
  const { ownsZone, resolveTxt } = deps()
  const found = (await ownsZone(projectId, site.hostname)) || (await resolveTxt(record.name).catch(() => [])).some((parts) => parts.join('') === record.value)
  if (!found) throw status(409, `No TXT record ${record.name} with the value ${record.value} yet`)
  const [saved] = await db.update(sites).set({ verifiedAt: new Date(), status: 'provisioning' }).where(eq(sites.id, id)).returning()
  await queueSiteJob(saved!, 'site.provision', actor)
  return { verified: true }
}
