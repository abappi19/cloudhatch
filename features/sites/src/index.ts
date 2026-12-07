import { Elysia } from 'elysia'
import { sitesRoutes as routes } from './routes'
import './services/project-hooks.service'
import { renewSiteCertificates } from './services/site-jobs.service'

let renewing: Timer | undefined

/** Static websites from buckets, under /v1/projects/:project/sites, with a daily check for certificates to renew. */
export const sitesFeature = new Elysia({ name: 'feature-sites' })
  .use(routes)
  .onStart(() => {
    renewing = setInterval(
      () => renewSiteCertificates().catch((error) => console.error(`Site certificate renewal failed: ${(error as Error).message}`)),
      86_400_000,
    )
  })
  .onStop(() => clearInterval(renewing))

export { configureSites, type SiteDeps } from './services/deps.service'
export { siteJobs, renewSiteCertificates } from './services/site-jobs.service'
export { sitesHaproxy } from './services/render.service'
export { SITES_HTTPS_BIND } from './consts/sites.const'
export { deleteProjectSites } from './services/project-hooks.service'
export { sites, type Site } from './db/sites.schema'
