import { Elysia } from 'elysia'
import { volumesRoutes } from './routes'
import './services/project-hooks.service'
import './services/node-hooks.service'
import './resources/volume.resource'

/** Block volumes, under /v1/projects/:project/volumes. */
export const volumesFeature = new Elysia({ name: 'feature-volumes' }).use(volumesRoutes)

export { volumeJobs } from './services/volume-jobs.service'
export { getVolume, change as changeVolume } from './services/volumes.service'
export { deleteProjectVolumes } from './services/project-hooks.service'
export { volumes, type Volume } from './db/volumes.schema'
export { createVolume, deleteVolume, listVolumes, updateVolume } from './services/volumes.service'
export { attachVolume, detachVolume } from './services/attachments.service'
