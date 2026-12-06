import { db } from '@cloudhatch/db'
import { activity } from '@cloudhatch/db/schema/activity.schema'

export type NewActivity = Omit<typeof activity.$inferInsert, 'id' | 'createdAt'>

/** Writes one line of a resource's history, for a change made outside a job (jobs write their own when they end). */
export const recordActivity = async (entry: NewActivity) => {
  await db.insert(activity).values(entry)
}
