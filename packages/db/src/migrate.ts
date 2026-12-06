import type { MigrationMeta } from 'drizzle-orm/migrator'
import { db } from './client.service'
import { migrations } from './migrations.macro' with { type: 'macro' }

// drizzle's own bun-sqlite migrate() reads the folder, then does this; the migrations come from the macro
// instead, so the compiled binary carries them.
type Internals = { dialect: { migrate(migrations: MigrationMeta[], session: unknown, config: object): void }; session: unknown }

/**
 * Applies the migrations in packages/db/drizzle/ that the database doesn't have yet. The control plane runs
 * this when it starts, before it listens. Every migration is expand then contract (CONVENTIONS.md), so the
 * previous release still runs on the new schema.
 */
export function migrate() {
  const { dialect, session } = db as unknown as Internals
  dialect.migrate(migrations(), session, {})
}
