import { readMigrationFiles } from 'drizzle-orm/migrator'
import { fileURLToPath } from 'node:url'

/**
 * The migrations in packages/db/drizzle/, read the way drizzle reads them. Imported `with { type: 'macro' }`,
 * so `bun build --compile` runs this while it bundles and puts the result in the binary, which then needs no
 * drizzle/ folder beside it. Run from source (and under Vitest), it reads the folder when called.
 */
export const migrations = () => readMigrationFiles({ migrationsFolder: fileURLToPath(new URL('../drizzle', import.meta.url)) })
