import { inProject } from '../queries/resource.query'
import type { CreateSiteValues, SiteSettingsValues } from '../schemas/site.schema'
import { ok } from './api.service'

const site = (project: string, id: string) => inProject(project).sites({ site: id })

// An empty error document means none.
const settings = ({ errorDocument, ...v }: SiteSettingsValues) => ({ ...v, errorDocument: errorDocument || null })

export const createSite = (project: string, { hostname, bucketId, ...v }: CreateSiteValues) =>
  ok(inProject(project).sites.post({ hostname, bucketId, ...settings(v) }))

export const updateSite = (project: string, id: string, v: SiteSettingsValues) => ok(site(project, id).patch(settings(v)))

/** Checks the TXT record; once it's there the site gets its certificate and goes live. */
export const verifySite = (project: string, id: string) => ok(site(project, id).verify.post())

/** Empties the site's cache on every edge node. */
export const purgeSite = (project: string, id: string) => ok(site(project, id).purge.post({}))
