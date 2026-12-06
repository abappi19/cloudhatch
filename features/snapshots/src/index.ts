import { Elysia } from 'elysia'
import { routes } from './routes'
import './services/project-hooks.service'

/** Snapshots of volumes and of instances, under /v1/projects/:project/snapshots and /instance-snapshots. */
export const snapshotsFeature = new Elysia({ name: 'feature-snapshots' }).use(routes)

export { snapshotJobs } from './services/snapshot-jobs.service'
export { instanceSnapshotJobs } from './services/instance-snapshot-jobs.service'
export { snapshots, type Snapshot } from './db/snapshots.schema'
export { instanceSnapshots, type InstanceSnapshot } from './db/instance-snapshots.schema'
