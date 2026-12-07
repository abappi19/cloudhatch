import { afterAll, describe, expect, test } from 'vitest'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { eq } from 'drizzle-orm'
import { db } from '@cloudhatch/db'
import { orgs, projects } from '@cloudhatch/db/schema/orgs.schema'
import { runOne } from '@cloudhatch/jobs'

// Metrics and an alarm for real: the pinned VictoriaMetrics binary (CLOUDHATCH_VICTORIAMETRICS_BIN, from its
// vendor manifest) as this user on a high port. An instance's state is recorded, the chart's range query
// reads it back, and an alarm on it fires its webhook at a local receiver. Skipped without the binary.
const bin = process.env.CLOUDHATCH_VICTORIAMETRICS_BIN
const enabled = Boolean(bin && existsSync(bin))
const PORT = 18_428

describe.skipIf(!enabled)('metrics and alarms on VictoriaMetrics (set CLOUDHATCH_VICTORIAMETRICS_BIN)', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'cloudhatch-vm-'))
  const server = enabled ? Bun.spawn([bin!, `-storageDataPath=${dir}`, `-httpListenAddr=127.0.0.1:${PORT}`], { stdout: 'ignore', stderr: 'ignore' }) : undefined
  const hooks: unknown[] = []
  const receiver = Bun.serve({ port: 0, hostname: '127.0.0.1', fetch: async (req) => (hooks.push(await req.json()), new Response('ok')) })
  afterAll(async () => {
    receiver.stop(true)
    server?.kill()
    await server?.exited
    rmSync(dir, { recursive: true, force: true })
  })
  // The features read the URL when they load, so it is set before they are imported.
  process.env.CLOUDHATCH_VICTORIAMETRICS_URL = `http://127.0.0.1:${PORT}`
  const { queryMetric, recordInstanceState } = await import('@cloudhatch/feature-metrics')
  const { alarms, alarmHandlers, safeFetch } = await import('..')
  const { createAlarm } = await import('../services/alarms.service')

  test('recorded state comes back from a range query, and an alarm crossing its threshold calls its webhook', { timeout: 60_000 }, async () => {
    for (
      let i = 0;
      i < 100 &&
      !(await fetch(`http://127.0.0.1:${PORT}/health`).then(
        (r) => r.ok,
        () => false,
      ));
      i++
    )
      await Bun.sleep(100)
    const [org] = await db.insert(orgs).values({ name: 'acme' }).returning()
    const [project] = await db.insert(projects).values({ orgId: org!.id, name: 'web' }).returning()

    // A reading a minute for the last five minutes: 2 GiB of memory in use.
    const now = Date.now()
    for (let m = 5; m >= 1; m--) await recordInstanceState(project!.id, 'i-1', { memory: { usage: 2 * 1024 ** 3 } }, new Date(now - m * 60_000))
    await fetch(`http://127.0.0.1:${PORT}/internal/force_flush`)

    const points = await queryMetric({
      projectId: project!.id,
      resourceId: 'i-1',
      metric: 'memory',
      start: new Date(now - 6 * 60_000),
      end: new Date(now),
      stepSeconds: 60,
    })
    expect(points.length).toBeGreaterThanOrEqual(3)
    expect(points.every((p) => p.value === 2 * 1024 ** 3)).toBe(true)

    const alarm = await createAlarm(
      project!.id,
      {
        name: 'memory-high',
        resourceId: 'i-1',
        metric: 'memory',
        comparison: '>',
        threshold: 1024 ** 3,
        periodSeconds: 60,
        evaluationPeriods: 2,
        webhookUrl: `http://127.0.0.1:${receiver.port}/hook`,
      },
      { actor: 'test' },
    )
    if (alarm === 'taken') throw new Error('taken')
    // safeFetch refuses loopback; the test's sender lets the local receiver through, as production can't.
    const handlers = alarmHandlers({ send: (url, init) => safeFetch(url, init, { isBlocked: () => false }) })
    await runOne(handlers, 'test')
    expect((await db.select().from(alarms).where(eq(alarms.id, alarm.id)).get())?.state).toBe('ALARM')
    expect(hooks).toHaveLength(1)
    expect(JSON.stringify(hooks[0])).toContain('ALARM')
  })
})
