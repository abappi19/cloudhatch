import { dirname, join } from 'node:path'

// ponytail: read here, not through @cloudhatch/core's env, until core checks them with the rest.
/** The control plane's database file, as @cloudhatch/db opens it. */
export const DB_PATH = process.env.CLOUDHATCH_DB ?? 'data/cloudhatch.db'
/** Where backups go: CLOUDHATCH_BACKUP_DIR, or `backups/` beside the database. */
export const BACKUP_DIR = process.env.CLOUDHATCH_BACKUP_DIR ?? join(dirname(DB_PATH), 'backups')
export const BACKUP_EVERY_MS = 24 * 3_600_000
export const BACKUPS_KEPT = 7
/** The services the health page checks, when they are set up: name and URL of its `/health`. */
export const SERVICES = [
  ['metrics', process.env.CLOUDHATCH_VICTORIAMETRICS_URL],
  ['logs', process.env.CLOUDHATCH_VICTORIALOGS_URL],
] as const

/** The backup job's resource: there is one, for the whole cluster. */
export const BACKUP_RESOURCE = 'cluster-database'
