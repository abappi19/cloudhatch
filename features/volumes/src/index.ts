import { Elysia } from 'elysia'
import { volumesRoutes } from './routes'

/** Block volumes, under /v1/projects/:project/volumes. */
export const volumesFeature = new Elysia({ name: 'feature-volumes' }).use(volumesRoutes)

export { volumeJobs } from './services/volume-jobs.service'
export { getVolume, change as changeVolume } from './services/volumes.service'
export { volumes, type Volume } from './db/volumes.schema'
export { projectScope } from './middlewares/project.middleware'
