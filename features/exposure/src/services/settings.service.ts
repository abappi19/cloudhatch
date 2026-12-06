import { eq } from 'drizzle-orm'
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
