import { afterAll, expect, test, vi } from 'vitest'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// A console build of two files, which the route loads when it is imported.
const dist = join(tmpdir(), `cloudhatch-console-${process.pid}`)
mkdirSync(join(dist, 'assets'), { recursive: true })
writeFileSync(join(dist, 'index.html'), '<div id="root"></div>')
writeFileSync(join(dist, 'assets', 'index-abc123.js'), 'console.log(1)')
afterAll(() => rmSync(dist, { recursive: true, force: true }))

const load = async (dir: string) => {
  vi.resetModules()
  process.env.CLOUDHATCH_CONSOLE_DIST = dir
  const { consoleRoute } = await import('../routes/console.route')
  return (path: string) => consoleRoute.handle(new Request(`http://localhost${path}`))
}

test('the console is served at /, with its assets cached and unknown paths given to its router', async () => {
  const get = await load(dist)
  const index = await get('/')
  expect(await index.text()).toBe('<div id="root"></div>')
  expect(index.headers.get('cache-control')).toBe('no-cache')
  const asset = await get('/assets/index-abc123.js')
  expect(asset.headers.get('content-type')).toContain('javascript')
  expect(asset.headers.get('cache-control')).toContain('immutable')
  expect(await (await get('/instances/i-123')).text()).toBe('<div id="root"></div>')
  expect((await get('/v1/nope')).status).toBe(404)
})

test('a build without the console shows a page that says so', async () => {
  const get = await load(join(dist, 'missing'))
  expect(await (await get('/')).text()).toContain('This build of cloudhatch has no console.')
})
