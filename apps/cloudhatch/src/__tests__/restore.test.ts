import { afterAll, expect, test } from 'vitest'
import { Database } from 'bun:sqlite'
import { existsSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { restoreBackup } from '../services/restore.service'

const dir = join(tmpdir(), `cloudhatch-restore-${process.pid}`)
afterAll(() => rmSync(dir, { recursive: true, force: true }))
const server = Bun.serve({ port: 0, fetch: () => new Response('ok') })
afterAll(() => {
  server.stop(true)
})

test('restore refuses while cloudhatch runs, then puts the backup in place and keeps the old database', async () => {
  const backup = join(dir, 'backup.db')
  const live = join(dir, 'cloudhatch.db')
  Bun.spawnSync(['mkdir', '-p', dir])
  const db = new Database(backup, { create: true })
  db.run('CREATE TABLE jobs (id TEXT)')
  db.close()
  await Bun.write(live, 'the old one')

  await expect(restoreBackup([`http://localhost:${server.port}`], backup, live)).rejects.toThrow('Stop it first')
  const saved = await restoreBackup(['http://localhost:9'], backup, live)
  expect(readFileSync(saved!, 'utf8')).toBe('the old one')
  expect(readFileSync(live)).toEqual(readFileSync(backup))
  expect(existsSync(live)).toBe(true)
})
