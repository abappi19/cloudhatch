import { eq, sql } from 'drizzle-orm'
import { status } from 'elysia'
import { db } from '@cloudhatch/db'
import { sites } from '../db/sites.schema'
import { findSite, queueSiteJob } from './sites.service'

/**
 * Empties the site's cache on the edge nodes. HAProxy's cache can't drop one path, so a purge of a prefix
 * empties the whole site's cache too: the site moves to a new, empty cache and the old one is let go.
 */
export async function purgeSite(projectId: string, id: string, prefix: string | undefined, actor: string) {
  const site = await findSite(projectId, id)
  if (site.status !== 'available') throw status(409, `The site is ${site.status}`)
  const [saved] = await db
    .update(sites)
    .set({ cacheGeneration: sql`${sites.cacheGeneration} + 1` })
    .where(eq(sites.id, id))
    .returning()
  await queueSiteJob(saved!, 'site.purge', actor)
  return { purged: prefix ?? '/', cacheGeneration: saved!.cacheGeneration }
}
