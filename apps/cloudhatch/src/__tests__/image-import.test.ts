import { expect, test } from 'vitest'
import { imageImport } from '../services/image-import.service'

const body = { id: 'img-1', url: 'https://example.com/web.ova', format: 'ova', name: 'web', project: 'prj-a' }

test('starts an import once, reports it, and refuses a bad body', async () => {
  let runs = 0
  let finish: (made: { fingerprint: string; diskGb: number }) => void = () => {}
  const run = () => {
    runs++
    return new Promise<{ fingerprint: string; diskGb: number }>((resolve) => (finish = resolve))
  }
  expect(imageImport('PUT', '/cloudhatch/image-import', body, '/sock', run).body.metadata).toEqual({ state: 'running' })
  imageImport('PUT', '/cloudhatch/image-import', body, '/sock', run)
  expect(runs).toBe(1)
  finish({ fingerprint: 'abc', diskGb: 20 })
  await Bun.sleep(0)
  expect(imageImport('GET', '/cloudhatch/image-import/img-1', undefined, '/sock').body.metadata).toEqual({ state: 'done', fingerprint: 'abc', diskGb: 20 })
  expect(imageImport('GET', '/cloudhatch/image-import/img-2', undefined, '/sock').status).toBe(404)
  expect(imageImport('PUT', '/cloudhatch/image-import', { ...body, url: 'file:///etc/passwd' }, '/sock').status).toBe(400)
  expect(imageImport('PUT', '/cloudhatch/image-import', { ...body, id: '../x' }, '/sock').status).toBe(400)
})
