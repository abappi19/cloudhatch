import { Elysia } from 'elysia'
import { instanceSnapshotsRoutes } from './instance-snapshots'
import { snapshotsRoutes } from './snapshots'

// Everything under /v1/projects/:project that this feature serves.
export const routes = new Elysia({ prefix: '/v1/projects/:project' }).use(snapshotsRoutes).use(instanceSnapshotsRoutes)
