export {}
// Runs before each test file (each workspace's vitest.config.ts `setupFiles`). Vitest loads every file's
// modules afresh, so each file gets its own in-memory database, migrated, and files never share rows.
process.env.CLOUDHATCH_DB = ':memory:'
process.env.CLOUDHATCH_ADMIN_TOKEN = 'test-admin-token'

const { migrate } = await import('@cloudhatch/db/migrate')
migrate()
