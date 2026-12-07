import { and, eq, isNotNull, lt, ne } from 'drizzle-orm'
import { db } from '@cloudhatch/db'
import type { Handler, Handlers } from '@cloudhatch/jobs'
import { RENEW_DAYS } from '../consts/sites.const'
import { type Site, sites } from '../db/sites.schema'
import { deps } from './deps.service'
import { queueSiteJob } from './sites.service'

const DAY_MS = 86_400_000
const settle = (id: string, set: Partial<Site>) => db.update(sites).set(set).where(eq(sites.id, id))

/**
 * The site jobs. `applyHaproxy` rewrites the edge nodes' whole HAProxy config, the sites' part included
 * (features/load-balancers). `site.provision` gets or renews the certificate first. A job whose last
 * attempt fails leaves the site in status `error`.
 */
export const siteJobs = ({ applyHaproxy }: { applyHaproxy: () => Promise<void> }): Handlers => {
  const apply: Handler = async (job) => {
    const site = await db.select().from(sites).where(eq(sites.id, job.resourceId)).get()
    if (!site || site.status === 'deleting') return { done: true }
    await applyHaproxy()
    await settle(site.id, { status: 'available' })
    return { done: true }
  }
  const handlers: Handlers = {
    async 'site.provision'(job) {
      const site = await db.select().from(sites).where(eq(sites.id, job.resourceId)).get()
      if (!site?.verifiedAt || site.status === 'deleting') return { done: true }
      if (!site.certificateExpiresAt || site.certificateExpiresAt.getTime() - Date.now() < RENEW_DAYS * DAY_MS) {
        // Served over plain HTTP first, so the CA's HTTP-01 challenge for the hostname reaches the control plane.
        await applyHaproxy()
        const issued = await deps().issueCertificate(site.hostname)
        // The key comes sealed, and is unsealed only to render the edge config.
        await settle(site.id, { certificate: issued.certificate, privateKey: issued.privateKey, certificateExpiresAt: issued.expiresAt })
      }
      return apply(job)
    },
    'site.update': apply,
    'site.purge': apply,
    async 'site.delete'(job) {
      await db.delete(sites).where(eq(sites.id, job.resourceId))
      await applyHaproxy()
      return { done: true }
    },
  }
  return Object.fromEntries(
    Object.entries(handlers).map(([kind, handler]) => [
      kind,
      (async (job) => {
        try {
          return await handler(job)
        } catch (error) {
          if (job.attempts + 1 >= job.maxAttempts) await settle(job.resourceId, { status: 'error' })
          throw error
        }
      }) as Handler,
    ]),
  )
}

/** Queues a renewal for each site whose certificate has fewer than RENEW_DAYS days left. */
export async function renewSiteCertificates() {
  const due = await db
    .select()
    .from(sites)
    .where(and(isNotNull(sites.verifiedAt), ne(sites.status, 'deleting'), lt(sites.certificateExpiresAt, new Date(Date.now() + RENEW_DAYS * DAY_MS))))
  for (const site of due) await queueSiteJob(site, 'site.provision', 'system')
}
