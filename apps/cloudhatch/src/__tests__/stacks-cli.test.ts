import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, expect, test } from 'vitest'
import { runStacksCli } from '../services/stacks-cli.service'

// A stand-in for the stacks API: records the calls, plans two changes, and applies at once.
const calls: string[] = []
let status = 'applying'
const api = Bun.serve({
  port: 0,
  hostname: '127.0.0.1',
  fetch(req) {
    const { pathname } = new URL(req.url)
    calls.push(`${req.method} ${pathname} ${req.headers.get('authorization')}`)
    if (pathname.includes('/broken/')) return Response.json({ message: 'The template has problems.', problems: ['resources.a: bad'] }, { status: 400 })
    if (pathname.endsWith('/plan'))
      return Response.json({
        changes: [
          { name: 'net', type: 'cloudhatch::network::vpc', action: 'no-op' },
          { name: 'vm', type: 'cloudhatch::compute::instance', action: 'update', changed: ['instanceType'] },
          { name: 'key', type: 'cloudhatch::compute::key-pair', action: 'create' },
        ],
      })
    if (req.method === 'GET') {
      const now = status
      status = 'applied'
      return Response.json({ name: 'web', status: now, statusReason: null, outputs: { ip: '10.0.1.5' } })
    }
    return Response.json({}, { status: 202 })
  },
})
afterAll(() => api.stop())
process.env.CLOUDHATCH_URL = api.url.href.replace(/\/$/, '')
process.env.CLOUDHATCH_TOKEN = 'tok'
const file = join(mkdtempSync(join(tmpdir(), 'stacks-cli-')), 'web.yaml')
writeFileSync(file, 'resources: {}\n')

const run = async (args: string[], answer = false) => {
  const lines: string[] = []
  const code = await runStacksCli(args, { prompt: async () => answer, out: (line) => lines.push(line) })
  return { code, out: lines.join('\n') }
}

test('plan prints the change set, named after the file', async () => {
  const { code, out } = await run(['plan', '-f', file, '--project', 'prj-1'])
  expect(code).toBe(0)
  expect(out).toBe('~ update vm (cloudhatch::compute::instance): instanceType\n+ create key (cloudhatch::compute::key-pair)')
  expect(calls.at(-1)).toBe('POST /v1/projects/prj-1/stacks/web/plan Bearer tok')
})

test('apply asks first, then applies and waits, printing the outputs', async () => {
  calls.length = 0
  expect((await run(['apply', '-f', file, '--project', 'prj-1'])).code).toBe(1)
  expect(calls.some((c) => c.startsWith('PUT'))).toBe(false)
  const { code, out } = await run(['apply', '-f', file, '--project', 'prj-1', '--stack', 'web'], true)
  expect(code).toBe(0)
  expect(out).toContain('web: applying\nweb: applied\nip = 10.0.1.5')
  expect(calls).toContain('PUT /v1/projects/prj-1/stacks/web Bearer tok')
})

test("the API's problems are shown", async () => {
  await expect(run(['plan', '-f', file, '--project', 'p', '--stack', 'broken'])).rejects.toThrow('The template has problems.\n  resources.a: bad')
})
