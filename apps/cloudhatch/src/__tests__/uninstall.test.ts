import { afterAll, expect, test } from 'vitest'
import { existsSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { dataFiles, purge } from '../services/uninstall.service'

const server = Bun.serve({ port: 0, fetch: () => new Response('ok') })
afterAll(() => {
  server.stop(true)
})
const files = dataFiles(join(tmpdir(), `cloudhatch-purge-${process.pid}.db`), join(tmpdir(), `cloudhatch-purge-${process.pid}.json`))

test('purge refuses while cloudhatch answers, then deletes only the files that exist', async () => {
  for (const file of [files[0]!, files[1]!, files[3]!]) writeFileSync(file, 'x')
  await expect(purge([`http://localhost:${server.port}`], files)).rejects.toThrow('Stop it first')
  expect(existsSync(files[0]!)).toBe(true)

  expect(await purge(['http://localhost:9'], files)).toEqual([files[0], files[1], files[3]])
  expect(files.some((file) => existsSync(file))).toBe(false)
  expect(await purge(['http://localhost:9'], files)).toEqual([])
})
