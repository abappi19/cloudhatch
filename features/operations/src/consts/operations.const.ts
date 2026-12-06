import { env } from '@cloudhatch/core/consts/env'

/** The control plane's database file, read by name as @cloudhatch/db reads it; core checks it. */
export const DB_PATH = process.env.CLOUDHATCH_DB ?? 'data/cloudhatch.db'
export const BACKUP_DIR = env.CLOUDHATCH_BACKUP_DIR
export const BACKUP_EVERY_MS = 24 * 3_600_000
export const BACKUPS_KEPT = 7
/** The services the health page checks, when they are set up: name and URL of its `/health`. */
export const SERVICES = [
  ['metrics', env.CLOUDHATCH_VICTORIAMETRICS_URL],
  ['logs', env.CLOUDHATCH_VICTORIALOGS_URL],
] as const

/** The backup job's resource: there is one, for the whole cluster. */
export const BACKUP_RESOURCE = 'cluster-database'
