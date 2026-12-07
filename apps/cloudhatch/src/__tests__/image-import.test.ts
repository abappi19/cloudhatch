import { expect, test } from 'vitest'
import { imageImport } from '../services/image-import.service'

const metadata = (answer: ReturnType<typeof imageImport>) => ('metadata' in answer.body ? answer.body.metadata : undefined)

const body = { id: 'ami-1', url: 'https://example.com/web.ova', format: 'ova', name: 'web', project: 'prj-a' }

test('starts an import once, reports it, and refuses a bad body', async () => {
  let runs = 0
  let finish: (made: { fingerprint: string; diskGb: number }) => void = () => {}
  const run = () => {
    runs++
    return new Promise<{ fingerprint: string; diskGb: number }>((resolve) => (finish = resolve))
  }
  expect(metadata(imageImport('PUT', '/cloudhatch/image-import', body, '/sock', run))).toEqual({ state: 'running' })
  imageImport('PUT', '/cloudhatch/image-import', body, '/sock', run)
  expect(runs).toBe(1)
  finish({ fingerprint: 'abc', diskGb: 20 })
  await Bun.sleep(0)
  expect(metadata(imageImport('GET', '/cloudhatch/image-import/ami-1', undefined, '/sock'))).toEqual({ state: 'done', fingerprint: 'abc', diskGb: 20 })
  expect(imageImport('GET', '/cloudhatch/image-import/ami-2', undefined, '/sock').status).toBe(404)
  expect(imageImport('PUT', '/cloudhatch/image-import', { ...body, url: 'file:///etc/passwd' }, '/sock').status).toBe(400)
  expect(imageImport('PUT', '/cloudhatch/image-import', { ...body, id: '../x' }, '/sock').status).toBe(400)
})
