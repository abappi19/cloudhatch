import { afterAll, expect, test } from 'vitest'
import { db } from '@cloudhatch/db'
import { orgs, projects } from '@cloudhatch/db/schema/orgs.schema'

// A fake VictoriaLogs: keeps what is shipped and answers every search with it, as JSON lines.
const shipped: { url: URL; body: string }[] = []
const searches: URLSearchParams[] = []
const fake = Bun.serve({
  port: 0,
  async fetch(req) {
    const url = new URL(req.url)
    if (url.pathname === '/insert/jsonline') {
      shipped.push({ url, body: await req.text() })
      return new Response()
    }
    searches.push(url.searchParams)
    const rows = shipped
      .flatMap((s) => s.body.split('\n'))
      .map((line) => JSON.parse(line))
      .map(({ message, time, ...rest }) => JSON.stringify({ _time: time, _msg: message, ...rest }))
    return new Response(rows.join('\n') + '\n')
  },
})
afterAll(() => fake.stop())
process.env.CLOUDHATCH_VICTORIALOGS_URL = fake.url.origin
const { logsFeature, shipLogs } = await import('..')

const [org] = await db.insert(orgs).values({ name: 'acme' }).returning()
const [project] = await db.insert(projects).values({ orgId: org!.id, name: 'web' }).returning()
const get = (path: string) => logsFeature.handle(new Request(`http://localhost${path}`, { headers: { authorization: 'Bearer test-admin-token' } }))

test('ships lines as JSON lines, one stream per project, resource and stream name', async () => {
  await shipLogs([{ projectId: project!.id, resourceId: 'i-1', stream: 'console', message: 'booted', time: new Date('2026-01-01T00:00:00Z') }])
  expect(shipped[0]!.url.searchParams.get('_stream_fields')).toBe('project,resource,stream')
  expect(JSON.parse(shipped[0]!.body)).toEqual({
    project: project!.id,
    resource: 'i-1',
    stream: 'console',
    message: 'booted',
    time: '2026-01-01T00:00:00.000Z',
  })
})

test("searches only the project's lines, the text quoted as a phrase", async () => {
  const res = await get(`/v1/projects/${project!.id}/logs?resourceId=i-1&q=${encodeURIComponent('boot" or project:="x')}`)
  expect(res.status).toBe(200)
  expect((await res.json()).items).toEqual([{ time: '2026-01-01T00:00:00.000Z', resourceId: 'i-1', stream: 'console', message: 'booted' }])
  expect(searches.at(-1)!.get('query')).toBe(`project:="${project!.id}" resource:="i-1" "boot\\" or project:=\\"x" | sort by (_time desc)`)
})

test('an unknown project is refused', async () => {
  expect((await get('/v1/projects/prj-nope/logs')).status).toBe(404)
})
