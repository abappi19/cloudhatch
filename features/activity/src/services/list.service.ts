import { and, desc, eq, gte, lt, lte } from 'drizzle-orm'
import { db } from '@cloudhatch/db'
import { activity } from '@cloudhatch/db/schema/activity.schema'

export type ActivityFilter = {
  resourceId?: string
  resourceType?: string
  action?: string
  actor?: string
  since?: Date
  until?: Date
  /** The `next` of the page before, to read on from there. */
  before?: number
  limit?: number
}

/** A project's activity, newest first, one page at a time. `next` reads the page after, when there is one. */
export async function listActivity(projectId: string, { resourceId, resourceType, action, actor, since, until, before, limit = 50 }: ActivityFilter) {
  const rows = await db
    .select()
    .from(activity)
    .where(
      and(
        eq(activity.projectId, projectId),
        resourceId ? eq(activity.resourceId, resourceId) : undefined,
        resourceType ? eq(activity.resourceType, resourceType) : undefined,
        action ? eq(activity.action, action) : undefined,
        actor ? eq(activity.actor, actor) : undefined,
        since ? gte(activity.createdAt, since) : undefined,
        until ? lte(activity.createdAt, until) : undefined,
        before ? lt(activity.id, before) : undefined,
      ),
    )
    .orderBy(desc(activity.id))
    .limit(limit + 1)
  const items = rows.slice(0, limit)
  return { items, next: rows.length > limit ? items.at(-1)!.id : null }
}
