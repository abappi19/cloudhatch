import { Database } from 'bun:sqlite'
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, expect, test } from 'vitest'
import { backup, listBackups } from '../backup.service'
import { restore } from '../restore.service'

const dir = mkdtempSync(join(tmpdir(), 'cloudhatch-backup-'))
const dbPath = join(dir, 'cloudhatch.db')
afterAll(() => rmSync(dir, { recursive: true }))
// A live database in WAL mode, with a row still in its WAL, and the connection left open as the API's is.
const live = new Database(dbPath, { create: true })
live.run('PRAGMA journal_mode = WAL')
live.run('CREATE TABLE jobs (id TEXT)')
live.run("INSERT INTO jobs VALUES ('job-1')")
const rows = (path: string) => {
  const db = new Database(path, { readonly: true })
  const ids = db
    .query<{ id: string }, []>('SELECT id FROM jobs')
    .all()
    .map((r) => r.id)
  db.close()
  return ids
}

test('backs up the live database, WAL included, and keeps the newest few', () => {
  const backups = join(dir, 'backups')
  const first = backup(dbPath, backups, { at: new Date('2026-01-01T00:00:00Z') })
  expect(rows(first)).toEqual(['job-1'])
  for (const day of [2, 3, 4]) backup(dbPath, backups, { keep: 3, at: new Date(`2026-01-0${day}T00:00:00Z`) })
  expect(listBackups(backups).map((b) => b.name)).toEqual([
    'cloudhatch-2026-01-04T00-00-00.000Z.db',
    'cloudhatch-2026-01-03T00-00-00.000Z.db',
    'cloudhatch-2026-01-02T00-00-00.000Z.db',
  ])
  expect(listBackups(join(dir, 'none'))).toEqual([])
})

test('restores a backup, keeping the database it replaces', () => {
  const [newest] = listBackups(join(dir, 'backups'))
  live.run("INSERT INTO jobs VALUES ('job-2')")
  live.close()
  const saved = restore(newest!.path, dbPath, { at: new Date('2026-02-01T00:00:00Z') })
  expect(rows(dbPath)).toEqual(['job-1'])
  expect(rows(saved!)).toEqual(['job-1', 'job-2'])
})

test('refuses a file that is not a cloudhatch backup, and changes nothing', () => {
  const junk = join(dir, 'junk.db')
  writeFileSync(junk, 'not sqlite')
  expect(() => restore(junk, dbPath)).toThrow('not a usable backup')
  const other = join(dir, 'other.db')
  new Database(other, { create: true }).run('CREATE TABLE t (x)')
  expect(() => restore(other, dbPath)).toThrow('not a cloudhatch database')
  expect(existsSync(dbPath)).toBe(true)
  expect(rows(dbPath)).toEqual(['job-1'])
})
