import { afterEach, expect, test, vi } from 'vitest'
import { db } from '@cloudhatch/db'
import { orgs, projects } from '@cloudhatch/db/schema/orgs.schema'
import { schedulesFeature } from '../..'

const [org] = await db.insert(orgs).values({ name: 'acme' }).returning()
const [project] = await db.insert(projects).values({ orgId: org!.id, name: 'web' }).returning()
afterEach(() => vi.useRealTimers())

const preview = async (cron: string, timeZone: string | undefined, now: string) => {
  vi.useFakeTimers({ now: new Date(now), toFake: ['Date'] })
  const res = await schedulesFeature.handle(
    new Request(`http://localhost/v1/projects/${project!.id}/schedules/preview`, {
      method: 'POST',
      headers: { authorization: 'Bearer test-admin-token', 'content-type': 'application/json' },
      body: JSON.stringify({ cron, timeZone }),
    }),
  )
  return { status: res.status, body: await res.json() }
}

test('the next 5 runs, in UTC by default', async () => {
  expect(await preview('0 */6 * * *', undefined, '2026-12-06T01:00:00Z')).toEqual({
    status: 200,
    body: {
      runs: ['2026-12-06T06:00:00.000Z', '2026-12-06T12:00:00.000Z', '2026-12-06T18:00:00.000Z', '2026-12-07T00:00:00.000Z', '2026-12-07T06:00:00.000Z'],
    },
  })
})

test('across DST the wall clock holds: 09:00 Berlin moves from 08:00 to 07:00 UTC, and a skipped 02:30 is left out', async () => {
  expect((await preview('0 9 * * *', 'Europe/Berlin', '2027-03-26T12:00:00Z')).body.runs).toEqual([
    '2027-03-27T08:00:00.000Z',
    '2027-03-28T07:00:00.000Z',
    '2027-03-29T07:00:00.000Z',
    '2027-03-30T07:00:00.000Z',
    '2027-03-31T07:00:00.000Z',
  ])
  expect((await preview('30 2 * * *', 'Europe/Berlin', '2027-03-27T12:00:00Z')).body.runs.slice(0, 2)).toEqual([
    '2027-03-29T00:30:00.000Z',
    '2027-03-30T00:30:00.000Z',
  ])
  // New York falls back on 2027-11-07: 01:30 happens twice, and both run.
  expect((await preview('30 1 * * *', 'America/New_York', '2027-11-07T04:00:00Z')).body.runs.slice(0, 3)).toEqual([
    '2027-11-07T05:30:00.000Z',
    '2027-11-07T06:30:00.000Z',
    '2027-11-08T06:30:00.000Z',
  ])
})

test('a bad expression or time zone is a 400 with the reason, and a date that never comes gives no runs', async () => {
  expect(await preview('61 * * * *', 'UTC', '2026-12-06T00:00:00Z')).toEqual({ status: 400, body: { message: 'The minute field allows 0-59, not 61.' } })
  expect((await preview('0 9 * * *', 'Mars/Base', '2026-12-06T00:00:00Z')).status).toBe(400)
  expect((await preview('0 0 30 2 *', 'UTC', '2026-12-06T00:00:00Z')).body).toEqual({ runs: [] })
})
