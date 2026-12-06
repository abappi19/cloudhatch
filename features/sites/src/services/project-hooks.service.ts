import { and, eq, ne } from 'drizzle-orm'
import { db } from '@cloudhatch/db'
import { registerProjectHooks } from '@cloudhatch/feature-projects'
import { sites } from '../db/sites.schema'
import { queueSiteJob } from './sites.service'

/** Takes a deleted project's sites off the edge nodes, each by its job. Safe to run twice. */
export async function deleteProjectSites(projectId: string) {
  const left = await db
    .select()
    .from(sites)
    .where(and(eq(sites.projectId, projectId), ne(sites.status, 'deleting')))
  for (const site of left) {
    await db.update(sites).set({ status: 'deleting' }).where(eq(sites.id, site.id))
    await queueSiteJob(site, 'site.delete', 'system')
  }
}

registerProjectHooks({ name: 'sites', onProjectDelete: deleteProjectSites })
