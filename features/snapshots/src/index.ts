import { Elysia } from 'elysia'
import { snapshotsRoutes } from './routes'
import './services/project-hooks.service'

/** Volume snapshots, under /v1/projects/:project/snapshots. */
export const snapshotsFeature = new Elysia({ name: 'feature-snapshots' }).use(snapshotsRoutes)

export { snapshotJobs } from './services/snapshot-jobs.service'
export { snapshots, type Snapshot } from './db/snapshots.schema'
