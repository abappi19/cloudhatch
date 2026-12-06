import { Database } from 'bun:sqlite'
import { copyFileSync, existsSync, renameSync } from 'node:fs'

/**
 * Puts the backup at `file` in place of the database at `dbPath`. Run it only while the control plane is
 * stopped. The backup is checked first (a SQLite file that passes its integrity check and has cloudhatch's
 * tables); the database it replaces, with its WAL, is kept beside it as `<dbPath>.before-restore-<time>`.
 * Returns that path, or undefined when there was no database.
 */
export function restore(file: string, dbPath: string, { at = new Date() } = {}) {
  const check = new Database(file, { readonly: true })
  try {
    const integrity = check.query<{ integrity_check: string }, []>('PRAGMA integrity_check').get()?.integrity_check
    if (integrity !== 'ok') throw new Error(`${file} is damaged: ${integrity}`)
    if (!check.query("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'jobs'").get()) throw new Error(`${file} is not a cloudhatch database`)
  } catch (error) {
    throw new Error(`${file} is not a usable backup: ${(error as Error).message}`)
  } finally {
    check.close()
  }
  let saved: string | undefined
  if (existsSync(dbPath)) {
    saved = `${dbPath}.before-restore-${at.toISOString().replaceAll(':', '-')}`
    for (const suffix of ['', '-wal', '-shm']) if (existsSync(dbPath + suffix)) renameSync(dbPath + suffix, saved + suffix)
  }
  copyFileSync(file, dbPath)
  return saved
}
