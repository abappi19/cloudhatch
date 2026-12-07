import { and, eq, ne } from 'drizzle-orm'
import { db } from '@cloudhatch/db'
import { registerProjectHooks } from '@cloudhatch/feature-projects'
import { images } from '../db/images.schema'
import { deleteImage } from './images.service'

registerProjectHooks({
  name: 'images',
  // Deletes every image of a deleted project, each by its job. Safe to run twice: the second run skips those being deleted.
  async onProjectDelete(projectId) {
    const left = await db
      .select({ id: images.id })
      .from(images)
      .where(and(eq(images.projectId, projectId), ne(images.status, 'deleting')))
    for (const { id } of left) await deleteImage(projectId, id, 'system')
  },
})
