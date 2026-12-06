import { and, desc, eq, gte, lt, lte } from 'drizzle-orm'
import { db } from '@cloudhatch/db'
import { DEFAULT_RETENTION_DAYS } from '../consts/access-log.const'
import { accessLog, accessLogSettings } from '../db/access-log.schema'

export const logRequest = async (row: typeof accessLog.$inferInsert) => {
  await db.insert(accessLog).values(row)
}

export type AccessLogFilter = { principalId?: string; ip?: string; path?: string; status?: number; since?: Date; until?: Date; before?: number; limit?: number }

/** The access log, newest first, a page at a time; `next` reads on. `path` matches the start of the path. */
export async function listAccessLog({ principalId, ip, path, status, since, until, before, limit = 100 }: AccessLogFilter) {
  const rows = await db
    .select()
    .from(accessLog)
    .where(
      and(
        principalId ? eq(accessLog.principalId, principalId) : undefined,
        ip ? eq(accessLog.ip, ip) : undefined,
        path ? and(gte(accessLog.path, path), lt(accessLog.path, `${path}￿`)) : undefined,
        status ? eq(accessLog.status, status) : undefined,
        since ? gte(accessLog.createdAt, since) : undefined,
        until ? lte(accessLog.createdAt, until) : undefined,
        before ? lt(accessLog.id, before) : undefined,
      ),
    )
    .orderBy(desc(accessLog.id))
    .limit(limit + 1)
  const items = rows.slice(0, limit)
  return { items, next: rows.length > limit ? items.at(-1)!.id : null }
}

export const retentionDays = async () => (await db.select().from(accessLogSettings).get())?.retentionDays ?? DEFAULT_RETENTION_DAYS

export const setRetentionDays = (days: number) =>
  db
    .insert(accessLogSettings)
    .values({ id: 1, retentionDays: days })
    .onConflictDoUpdate({ target: accessLogSettings.id, set: { retentionDays: days } })

/** Deletes the entries older than the retention. */
export async function pruneAccessLog(now = new Date()) {
  await db.delete(accessLog).where(lt(accessLog.createdAt, new Date(now.getTime() - (await retentionDays()) * 86_400_000)))
}
