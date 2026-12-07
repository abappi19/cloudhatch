import { Elysia } from 'elysia'
import { resourceTypesRoute } from './routes/resource-types.route'
import { stacksRoutes } from './routes'

/** YAML stacks under /v1/projects/:project/stacks, and the resource types they can declare. */
export const stacksFeature = new Elysia({ name: 'feature-stacks' }).use(stacksRoutes).use(resourceTypesRoute)
export { stackHandlers } from './services/stack-jobs.service'
export { stackResources, stacks, type Stack, type StackResource } from './db/stacks.schema'
