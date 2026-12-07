import { and, eq } from 'drizzle-orm'
import { status } from 'elysia'
import type { Principal } from '@cloudhatch/core/middlewares/guard'
import { db } from '@cloudhatch/db'
import { record } from '@cloudhatch/feature-iam'
import { engines, umamiClient } from '@cloudhatch/managed'
import { analyticsSites, managedServices } from '../db/managed-services.schema'
import { deps } from './deps.service'
import { credentialsOf } from './services.service'

type Site = typeof analyticsSites.$inferSelect

// ponytail: the snippet points at the Umami's private address until the L7 fleet publishes it with TLS (M7, M10).
const withSnippet = (site: Site, endpoint: string) => ({
  ...site,
  snippet: `<script defer src="http://${endpoint}:${engines.umami.port}/script.js" data-website-id="${site.websiteId}"></script>`,
})

/** The project's available Umami, signed in, or a 409 to answer with. */
async function umamiOf(projectId: string) {
  const service = await db
    .select()
    .from(managedServices)
    .where(and(eq(managedServices.projectId, projectId), eq(managedServices.engine, 'umami'), eq(managedServices.status, 'available')))
    .get()
  if (!service) throw status(409, 'Create a managed service with the umami engine first, and wait until it is available')
  const credentials = await credentialsOf(service)
  return { service, client: await umamiClient(engines.umami.url(credentials, service.endpoint!), credentials, deps().fetch) }
}

const endpointOf = async (serviceId: string) =>
  (await db.select({ endpoint: managedServices.endpoint }).from(managedServices).where(eq(managedServices.id, serviceId)).get())?.endpoint ?? ''

export async function listSites(projectId: string) {
  const sites = await db.select().from(analyticsSites).where(eq(analyticsSites.projectId, projectId)).orderBy(analyticsSites.name)
  return Promise.all(sites.map(async (site) => withSnippet(site, await endpointOf(site.serviceId))))
}

const findSite = (projectId: string, id: string) =>
  db
    .select()
    .from(analyticsSites)
    .where(and(eq(analyticsSites.projectId, projectId), eq(analyticsSites.id, id)))
    .get()

export async function getSite(projectId: string, id: string) {
  const site = await findSite(projectId, id)
  return site && withSnippet(site, await endpointOf(site.serviceId))
}

/** Adds the website to the project's Umami and returns the site with its tracking snippet. */
export async function createSite(projectId: string, input: { name: string; domain: string }, principal: Principal | null) {
  const { service, client } = await umamiOf(projectId)
  const websiteId = await client.createWebsite(input.name, input.domain)
  const [site] = await db
    .insert(analyticsSites)
    .values({ projectId, serviceId: service.id, websiteId, ...input })
    .returning()
  await record(principal, { projectId, resourceType: 'analytics-site', resourceId: site!.id, action: 'analytics-site.create' })
  return withSnippet(site!, service.endpoint!)
}

export async function deleteSite(projectId: string, id: string, principal: Principal | null) {
  const site = await findSite(projectId, id)
  if (!site) return false
  await (await umamiOf(projectId)).client.deleteWebsite(site.websiteId)
  await db.delete(analyticsSites).where(eq(analyticsSites.id, id))
  await record(principal, { projectId, resourceType: 'analytics-site', resourceId: id, action: 'analytics-site.delete' })
  return true
}

/** Umami's totals for the site between two times: page views, visitors, visits, bounces and time on site. */
export async function siteStats(projectId: string, id: string, startAt: Date, endAt: Date) {
  const site = await findSite(projectId, id)
  if (!site) return undefined
  return (await umamiOf(projectId)).client.stats(site.websiteId, startAt.getTime(), endAt.getTime())
}
