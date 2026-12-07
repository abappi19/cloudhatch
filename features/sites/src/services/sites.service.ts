import { and, eq } from 'drizzle-orm'
import { status } from 'elysia'
import { db } from '@cloudhatch/db'
import { buckets } from '@cloudhatch/feature-buckets'
import { enqueue } from '@cloudhatch/jobs'
import { verifyRecord } from '../consts/sites.const'
import { type Site, sites } from '../db/sites.schema'

type Settings = Partial<Pick<Site, 'prefix' | 'indexDocument' | 'errorDocument' | 'spa' | 'cacheMb' | 'cacheTtlSeconds'>>

/** A site as the API shows it: never its key or certificate, but the TXT record that verifies its hostname. */
const shown = ({ privateKey: _, certificate: __, verifyToken, ...site }: Site) => ({ ...site, verification: verifyRecord(site.hostname, verifyToken) })

export const listSites = async (projectId: string) => (await db.select().from(sites).where(eq(sites.projectId, projectId)).orderBy(sites.hostname)).map(shown)

export async function findSite(projectId: string, id: string) {
  const site = await db
    .select()
    .from(sites)
    .where(and(eq(sites.projectId, projectId), eq(sites.id, id)))
    .get()
  if (!site) throw status(404, 'Site not found')
  return site
}

export const getSite = async (projectId: string, id: string) => shown(await findSite(projectId, id))

export const queueSiteJob = (site: Site, kind: string, actor: string) =>
  enqueue({ kind, resourceType: 'site', resourceId: site.id, projectId: site.projectId, actor })

/** Serves a public bucket of the project on `hostname`, once the hostname is verified. */
export async function createSite(projectId: string, { hostname, bucketId, ...settings }: { hostname: string; bucketId: string } & Settings) {
  const bucket = await db
    .select()
    .from(buckets)
    .where(and(eq(buckets.projectId, projectId), eq(buckets.id, bucketId)))
    .get()
  if (!bucket) throw status(404, 'Bucket not found')
  if (!bucket.public) throw status(400, 'Make the bucket public first: the site reads its objects without a key')
  if (await db.select({ id: sites.id }).from(sites).where(eq(sites.hostname, hostname)).get()) throw status(409, `${hostname} is served by another site`)
  const [site] = await db
    .insert(sites)
    .values({ projectId, hostname, bucketId, ...settings, verifyToken: crypto.randomUUID().replaceAll('-', '') })
    .returning()
  return shown(site!)
}

/** Changes what the site serves or its cache, and applies it on the edge nodes. */
export async function updateSite(projectId: string, id: string, settings: Settings, actor: string) {
  const site = await findSite(projectId, id)
  if (site.status === 'deleting') throw status(409, 'The site is being deleted')
  const [saved] = await db.update(sites).set(settings).where(eq(sites.id, id)).returning()
  if (saved!.verifiedAt) await queueSiteJob(saved!, 'site.update', actor)
  return shown(saved!)
}

export async function deleteSite(projectId: string, id: string, actor: string) {
  const site = await findSite(projectId, id)
  const [saved] = await db.update(sites).set({ status: 'deleting' }).where(eq(sites.id, id)).returning()
  await queueSiteJob(site, 'site.delete', actor)
  return shown(saved!)
}
