/** Days the access log keeps until a cluster admin sets another. */
export const DEFAULT_RETENTION_DAYS = 30
export const PRUNE_EVERY_MS = 3_600_000
/** Only API requests are logged, not the console's files or /health. */
export const LOGGED = /^\/(v1|ec2)(\/|$)/
