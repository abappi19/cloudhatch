import { Database } from 'bun:sqlite'
import { mkdirSync, readdirSync, rmSync, statSync } from 'node:fs'
import { join } from 'node:path'

const NAME = /^cloudhatch-.*\.db$/

/** The backups in `dir`, newest first. */
export function listBackups(dir: string) {
  let files: string[]
  try {
    files = readdirSync(dir).filter((f) => NAME.test(f))
  } catch {
    return []
  }
  return files
    .map((name) => {
      const { size, mtime } = statSync(join(dir, name))
      return { name, path: join(dir, name), size, createdAt: mtime }
    })
    .toSorted((a, b) => b.name.localeCompare(a.name))
}

/**
 * Copies the database at `dbPath` to a new file in `dir` while the control plane runs: `VACUUM INTO` from a
 * second, read-only connection writes one consistent snapshot, WAL included, without blocking writers for
 * long. Then keeps only the newest `keep` backups. Returns the new backup's path.
 */
export function backup(dbPath: string, dir: string, { keep = 7, at = new Date() } = {}) {
  mkdirSync(dir, { recursive: true })
  const path = join(dir, `cloudhatch-${at.toISOString().replaceAll(':', '-')}.db`)
  const source = new Database(dbPath, { readonly: true })
  try {
    source.run('VACUUM INTO ?', [path])
  } finally {
    source.close()
  }
  for (const old of listBackups(dir).slice(keep)) rmSync(old.path)
  return path
}
