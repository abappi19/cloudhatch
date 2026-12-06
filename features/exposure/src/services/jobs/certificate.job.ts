import { and, eq, inArray } from 'drizzle-orm'
import { db } from '@cloudhatch/db'
import { jobs } from '@cloudhatch/db/schema/jobs.schema'
import { enqueue, type Handlers } from '@cloudhatch/jobs'
import { RENEW_BEFORE_MS } from '../../consts/exposure.const'
import { issueConsoleCertificate } from '../acme.service'
import { consoleDomain, getExposure } from '../settings.service'

/** `exposure.certificate`: one ACME order, start to finish. A failed order is retried with the engine's backoff. */
export const exposureJobs: Handlers = {
  'exposure.certificate': async () => {
    const expiresAt = await issueConsoleCertificate()
    return { done: true, state: { expiresAt: expiresAt.toISOString() } }
  },
}

/** Queues a certificate job for the domain unless one is already queued or running. */
export async function requestCertificate(actor = 'system') {
  const domain = await consoleDomain()
  if (!domain) return undefined
  const [pending] = await db
    .select({ id: jobs.id })
    .from(jobs)
    .where(and(eq(jobs.kind, 'exposure.certificate'), inArray(jobs.status, ['queued', 'running'])))
  return pending ?? enqueue({ kind: 'exposure.certificate', resourceType: 'certificate', resourceId: domain, actor })
}

/** Asks for a certificate when there is a domain and its certificate is missing, for another name, or near its end. */
export async function renewIfDue(now = Date.now()) {
  const settings = await getExposure()
  if (!(await consoleDomain())) return undefined
  const fresh = settings?.certificate && settings?.certificateExpiresAt && settings?.certificateExpiresAt.getTime() - now > RENEW_BEFORE_MS
  return fresh ? undefined : requestCertificate()
}
