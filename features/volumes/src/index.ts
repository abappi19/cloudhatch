import { eq, sum } from 'drizzle-orm'
import { Elysia } from 'elysia'
import { db } from '@cloudhatch/db'
import { registerProjectHooks } from '@cloudhatch/feature-projects'
import { volumes } from './db/volumes.schema'
import { volumesRoutes } from './routes'

registerProjectHooks({
  name: 'volumes',
  countUsage: async (projectId) => ({
    diskGb: Number(
      (
        await db
          .select({ gib: sum(volumes.sizeGib) })
          .from(volumes)
          .where(eq(volumes.projectId, projectId))
      )[0]!.gib ?? 0,
    ),
  }),
})

/** Block volumes, under /v1/projects/:project/volumes. */
export const volumesFeature = new Elysia({ name: 'feature-volumes' }).use(volumesRoutes)

export { volumeJobs } from './services/volume-jobs.service'
export { getVolume, change as changeVolume } from './services/volumes.service'
export { volumes, type Volume } from './db/volumes.schema'
