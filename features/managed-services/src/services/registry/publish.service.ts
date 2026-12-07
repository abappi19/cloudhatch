import { and, eq, isNotNull, lt, ne } from 'drizzle-orm'
import { db } from '@cloudhatch/db'
import { unseal } from '@cloudhatch/feature-iam'
import type { Handler } from '@cloudhatch/jobs'
import { engines, type EngineName } from '@cloudhatch/managed'
import { managedServices } from '../../db/managed-services.schema'
import { renderRegistries } from '../../utils/haproxy-registries.util'
import { deps } from '../deps.service'
import { loadService, queueJob, updateService } from '../services.service'

const DAY_MS = 86_400_000
/** Renew a registry's certificate when it has fewer days than this left. */
const RENEW_DAYS = 30

/** The registries' part of the edge config: every available registry with a hostname and a certificate. */
export async function registryHaproxy() {
  const rows = await db
    .select()
    .from(managedServices)
    .where(and(eq(managedServices.status, 'available'), isNotNull(managedServices.hostname), isNotNull(managedServices.certificate)))
  return renderRegistries(
    rows
      .filter((s) => s.endpoint)
      .map((s) => ({
        id: s.id,
        hostname: s.hostname!,
        certificate: `${s.certificate}\n${unseal(s.privateKey!)}`,
        upstream: `${s.endpoint}:${engines[s.engine as EngineName].port}`,
      })),
  )
}

/**
 * managed.publish: gets or renews the certificate of the registry's hostname (the edge serves ACME's
 * HTTP-01 challenge on port 80 first), then rewrites the edge config, which drops a registry without one.
 */
export const publishJob: Handler = async (job) => {
  const service = await loadService(job.resourceId)
  const due = !service.certificateExpiresAt || service.certificateExpiresAt.getTime() - Date.now() < RENEW_DAYS * DAY_MS
  if (service.hostname && service.status !== 'deleted' && due) {
    await deps().applyEdge()
    const issued = await deps().issueCertificate(service.hostname)
    await updateService(service.id, { certificate: issued.certificate, privateKey: issued.privateKey, certificateExpiresAt: issued.expiresAt })
  }
  await deps().applyEdge()
  return { done: true }
}

/** Queues a renewal for each published registry whose certificate has fewer than RENEW_DAYS days left. */
export async function renewRegistryCertificates() {
  const due = await db
    .select()
    .from(managedServices)
    .where(
      and(
        isNotNull(managedServices.hostname),
        ne(managedServices.status, 'deleted'),
        lt(managedServices.certificateExpiresAt, new Date(Date.now() + RENEW_DAYS * DAY_MS)),
      ),
    )
  for (const service of due) await queueJob(service, 'publish', 'system')
}
