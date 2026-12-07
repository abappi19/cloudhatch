import { db } from '@cloudhatch/db'
import { activity } from '@cloudhatch/db/schema/activity.schema'

export type NewActivity = Omit<typeof activity.$inferInsert, 'id' | 'createdAt'>

/** Writes one line of a resource's history, for a change made outside a job (jobs write their own when they end). */
export const recordActivity = async (entry: NewActivity) => {
  await db.insert(activity).values(entry)
}

/** Who made a change and from where: the actor and the request's address and user agent. */
export type Who = Pick<NewActivity, 'actor' | 'ip' | 'userAgent'>

/** The `Who` of a request's principal, as the guard found it; `system` without one. */
export const whoOf = (principal: { id: string; ip?: string; userAgent?: string } | null | undefined): Who => ({
  actor: principal?.id ?? 'system',
  ip: principal?.ip,
  userAgent: principal?.userAgent,
})
