import { migrate as apply } from 'drizzle-orm/bun-sqlite/migrator'
import { fileURLToPath } from 'node:url'
import { db } from './client.service'

/**
 * Applies the migrations in packages/db/drizzle/ that the database doesn't have yet. The control plane runs
 * this when it starts, before it listens. Every migration is expand then contract (CONVENTIONS.md), so the
 * previous release still runs on the new schema.
 */
export const migrate = () => apply(db, { migrationsFolder: fileURLToPath(new URL('../drizzle', import.meta.url)) })
