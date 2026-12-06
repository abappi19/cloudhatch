import { eq } from 'drizzle-orm'
import { isIP } from 'node:net'
import { env } from '@cloudhatch/core/consts/env'
import { db } from '@cloudhatch/db'
import { exposure } from '../db/exposure.schema'

export type Exposure = typeof exposure.$inferSelect

// Read on every request by the public-mode check, so kept in memory and refreshed on each save.
// ponytail: one control-plane process; read the row per request when the control plane runs on several nodes.
let cached: Exposure | undefined | null = null

export async function getExposure() {
  if (cached === null) cached = (await db.select().from(exposure).where(eq(exposure.id, 1)))[0]
  return cached
}

export async function saveExposure(values: Partial<Omit<Exposure, 'id'>>) {
  const [row] = await db
    .insert(exposure)
    .values({ id: 1, ...values })
    .onConflictDoUpdate({ target: exposure.id, set: values })
    .returning()
  cached = row
  return row!
}

/**
 * The name the console's certificate is for: the domain set here, else CLOUDHATCH_PUBLIC_URL's host when
 * it is a DNS name (an IP address or localhost can't get one from Let's Encrypt). Undefined without either.
 */
export async function consoleDomain(configured = env.CLOUDHATCH_PUBLIC_URL) {
  const domain = (await getExposure())?.domain
  if (domain) return domain
  const host = configured ? new URL(configured).hostname : undefined
  return host && !isIP(host) && host !== 'localhost' && host.includes('.') ? host : undefined
}
