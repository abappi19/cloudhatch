import { and, eq, ne, sum } from 'drizzle-orm'
import { db } from '@cloudhatch/db'
import { registerProjectHooks } from '@cloudhatch/feature-projects'
import { volumes } from '../db/volumes.schema'
import { change } from './volumes.service'

/** Deletes every volume of a deleted project, each by its job, which detaches it first. Safe to run twice. */
export async function deleteProjectVolumes(projectId: string) {
  const left = await db
    .select()
    .from(volumes)
    .where(and(eq(volumes.projectId, projectId), ne(volumes.status, 'deleting')))
  for (const volume of left) await change(volume, 'volume.delete', { status: 'deleting' }, 'system')
}

registerProjectHooks({
  name: 'volumes',
  onProjectDelete: deleteProjectVolumes,
  countUsage: async (projectId) => {
    const [row] = await db
      .select({ gib: sum(volumes.sizeGib) })
      .from(volumes)
      .where(eq(volumes.projectId, projectId))
    return { diskGb: Number(row?.gib ?? 0) }
  },
})
