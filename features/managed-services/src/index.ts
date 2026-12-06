import { Elysia } from 'elysia'
import { networkUsers } from '@cloudhatch/feature-vpcs'
import { sitesRoute } from './routes/analytics/sites'
import { managedServicesRoute } from './routes/managed-services'
import { managedNetworkUser } from './services/network-user.service'

networkUsers.push(managedNetworkUser)

export { analyticsSites, managedBackups, managedServices } from './db/managed-services.schema'
export { configureManaged } from './services/deps.service'
export { managedJobs } from './services/jobs/handlers.service'
export type { ManagedDeps } from './types/deps.type'

/**
 * Managed databases, caches and queues, and web analytics on Umami. The app calls `configureManaged` once
 * and runs `managedJobs` in its job worker.
 */
export const managedServicesFeature = new Elysia({ name: 'feature-managed-services', prefix: '/v1/projects/:project' })
  .use(managedServicesRoute)
  .use(sitesRoute)
