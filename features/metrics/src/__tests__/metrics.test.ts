import { afterAll, expect, test } from 'vitest'
import { db } from '@cloudhatch/db'
import { orgs, projects } from '@cloudhatch/db/schema/orgs.schema'

// A fake VictoriaMetrics: keeps what is imported and answers every range query with two points.
const imported: string[] = []
const queries: URLSearchParams[] = []
const fake = Bun.serve({
  port: 0,
  async fetch(req) {
    const url = new URL(req.url)
    if (url.pathname === '/api/v1/import/prometheus') {
      imported.push(await req.text())
      return new Response(null, { status: 204 })
    }
    queries.push(url.searchParams)
    return Response.json({
      status: 'success',
      data: {
        resultType: 'matrix',
        result: [
          {
            metric: {},
            values: [
              [1_700_000_000, '12.5'],
              [1_700_000_060, '40'],
            ],
          },
        ],
      },
    })
  },
})
afterAll(() => fake.stop())
process.env.CLOUDHATCH_VICTORIAMETRICS_URL = fake.url.origin
const { metricsFeature, recordInstanceState } = await import('..')

const [org] = await db.insert(orgs).values({ name: 'acme' }).returning()
const [project] = await db.insert(projects).values({ orgId: org!.id, name: 'web' }).returning()

test("an instance's state is imported as one sample per series, disks and NICs summed, without the loopback", async () => {
  await recordInstanceState(
    project!.id,
    'i-1',
    {
      cpu: { usage: 2_500_000_000 },
      memory: { usage: 1024 },
      disk: { root: { usage: 100 }, data: { usage: 50 } },
      network: {
        eth0: { counters: { bytes_received: 10, bytes_sent: 20 } },
        lo: { counters: { bytes_received: 999, bytes_sent: 999 } },
      },
    },
    new Date(1_700_000_000_000),
  )
  const sel = `{project="${project!.id}",resource="i-1"}`
  expect(imported[0]!.split('\n')).toEqual([
    `cloudhatch_instance_cpu_seconds_total${sel} 2.5 1700000000000`,
    `cloudhatch_instance_memory_bytes${sel} 1024 1700000000000`,
    `cloudhatch_instance_disk_bytes${sel} 150 1700000000000`,
    `cloudhatch_instance_network_receive_bytes_total${sel} 10 1700000000000`,
    `cloudhatch_instance_network_transmit_bytes_total${sel} 20 1700000000000`,
  ])
})

const get = (path: string) => metricsFeature.handle(new Request(`http://localhost${path}`, { headers: { authorization: 'Bearer test-admin-token' } }))

test('the query endpoint reads one resource of the project, a point per step', async () => {
  const res = await get(`/v1/projects/${project!.id}/metrics?resourceId=i-1&metric=cpu&start=2023-11-14T22:00:00Z&end=2023-11-14T23:00:00Z&step=60`)
  expect(res.status).toBe(200)
  expect(await res.json()).toEqual({
    metric: 'cpu',
    unit: 'percent',
    points: [
      { time: '2023-11-14T22:13:20.000Z', value: 12.5 },
      { time: '2023-11-14T22:14:20.000Z', value: 40 },
    ],
  })
  const query = queries.at(-1)!
  expect(query.get('query')).toBe(`rate(cloudhatch_instance_cpu_seconds_total{project="${project!.id}",resource="i-1"}) * 100`)
  expect(query.get('step')).toBe('60s')
  expect(query.get('start')).toBe('1699999200')
})

test('an unknown project or metric is refused', async () => {
  expect((await get('/v1/projects/prj-nope/metrics?resourceId=i-1&metric=cpu')).status).toBe(404)
  expect((await get(`/v1/projects/${project!.id}/metrics?resourceId=i-1&metric=load`)).status).toBe(422)
})
