import { afterAll, expect, test } from 'vitest'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { dataFiles, purge } from '../services/uninstall.service'

const server = Bun.serve({ port: 0, fetch: () => new Response('ok') })
afterAll(() => {
  server.stop(true)
})
const dir = join(tmpdir(), `cloudhatch-purge-${process.pid}`)
mkdirSync(dir, { recursive: true })
const files = dataFiles(join(dir, 'cloudhatch.db'), join(dir, 'etc'))

test('purge refuses while cloudhatch answers, then deletes the data and keys that exist, keeping backups', async () => {
  for (const file of [files[0]!, files[1]!, files[3]!]) writeFileSync(file, 'x')
  mkdirSync(files[4]!)
  writeFileSync(join(files[4]!, 'node.json'), '{}')
  mkdirSync(join(dir, 'backups'))
  await expect(purge([`http://localhost:${server.port}`], files)).rejects.toThrow('Stop it first')
  expect(existsSync(files[0]!)).toBe(true)

  // The database, its WAL, the master key and the config folder go; the backups stay.
  expect(await purge(['http://localhost:9'], files)).toEqual([files[0], files[1], files[3], files[4]])
  expect(existsSync(join(dir, 'backups'))).toBe(true)
  expect(files.some((file) => existsSync(file))).toBe(false)
  expect(await purge(['http://localhost:9'], files)).toEqual([])
})
