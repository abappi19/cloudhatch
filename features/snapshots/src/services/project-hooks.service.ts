import { eq } from 'drizzle-orm'
import { db } from '@cloudhatch/db'
import { registerProjectHooks } from '@cloudhatch/feature-projects'
import { snapshots } from '../db/snapshots.schema'

// A deleted project's snapshots go from Incus with its volumes (features/volumes deletes them); only the
// rows are left to remove. Snapshots count against no quota.
registerProjectHooks({
  name: 'snapshots',
  onProjectDelete: async (projectId) => {
    await db.delete(snapshots).where(eq(snapshots.projectId, projectId))
  },
})
