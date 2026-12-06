import { Elysia } from 'elysia'
import { openRoutes } from '@cloudhatch/core/middlewares/guard'
import { nodeUsageSources } from '@cloudhatch/feature-instances'
import { removalChecks } from '@cloudhatch/feature-nodes'
import { registerProjectHooks } from '@cloudhatch/feature-projects'
import { networkUsers } from '@cloudhatch/feature-vpcs'
import { sitesRoute } from './routes/analytics/sites'
import { managedServicesRoute } from './routes/managed-services'
import { registryTokenRoute } from './routes/registry/token.route'
import { managedNetworkUser } from './services/network-user.service'
import { managedOnNode } from './services/node-removal.service'
import { managedNodeUsage } from './services/placement.service'
import { managedProjectHooks } from './services/project-hooks.service'
import { renewRegistryCertificates } from './services/registry/publish.service'
import './resources/service.resource'

networkUsers.push(managedNetworkUser)
nodeUsageSources.push(managedNodeUsage)
removalChecks.push(managedOnNode)
registerProjectHooks(managedProjectHooks)
// Registry clients sign in there with HTTP Basic, which the route checks itself.
openRoutes.add('GET /v1/registry/token')

export { analyticsSites, managedBackups, managedServices } from './db/managed-services.schema'
export { configureManaged } from './services/deps.service'
export { managedJobs } from './services/jobs/handlers.service'
export type { ManagedDeps } from './types/deps.type'

/**
 * Managed databases, caches, queues and registries, and web analytics on Umami, under
 * /v1/projects/:project, and the registries' token service. The app runs `managedJobs` in its job worker.
 */
export const managedServicesFeature = new Elysia({ name: 'feature-managed-services' })
  .use(new Elysia({ prefix: '/v1/projects/:project' }).use(managedServicesRoute).use(sitesRoute))
  .use(registryTokenRoute)
  .onStart(() => {
    renewing = setInterval(
      () => renewRegistryCertificates().catch((error) => console.error(`Registry certificate renewal failed: ${(error as Error).message}`)),
      86_400_000,
    )
  })
  .onStop(() => clearInterval(renewing))

let renewing: Timer | undefined

// For the edge config (features/load-balancers): the registries' HAProxy part and where it listens.
export { registryHaproxy } from './services/registry/publish.service'
export { REGISTRY_HTTPS_BIND } from './utils/haproxy-registries.util'

// For scheduled jobs (features/schedules): a command in an instance, and a message to a queue.
export { run as runInInstance } from './services/jobs/exec.service'
export { send as sendMessage } from './services/nats/messages.service'
export { queueSubject } from './services/nats/queues.service'
