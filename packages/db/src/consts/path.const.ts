/** Whether this runs as the compiled `cloudhatch` binary, whose own files live under /$bunfs/. */
export const COMPILED = import.meta.url.includes('$bunfs')

/**
 * The control plane's database: CLOUDHATCH_DB when set, else where the packages put it for the binary
 * (/var/lib/cloudhatch), else `data/` under the directory a developer starts it from. Everything that
 * touches the database file (serve, uninstall --purge, restore, backups) uses this one.
 */
export const DB_PATH = process.env.CLOUDHATCH_DB ?? (COMPILED ? '/var/lib/cloudhatch/cloudhatch.db' : 'data/cloudhatch.db')
