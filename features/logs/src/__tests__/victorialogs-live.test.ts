import { afterAll, describe, expect, test } from 'vitest'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { db } from '@cloudhatch/db'
import { orgs, projects } from '@cloudhatch/db/schema/orgs.schema'

// Logs for real: the pinned VictoriaLogs binary (CLOUDHATCH_VICTORIALOGS_BIN, from its vendor manifest) as
// this user on a high port. Lines are shipped, then found by the API's search, kept to their project.
// Skipped without the binary.
const bin = process.env.CLOUDHATCH_VICTORIALOGS_BIN
const enabled = Boolean(bin && existsSync(bin))
const PORT = 18_429

describe.skipIf(!enabled)('logs on VictoriaLogs (set CLOUDHATCH_VICTORIALOGS_BIN)', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'cloudhatch-vl-'))
  const server = enabled ? Bun.spawn([bin!, `-storageDataPath=${dir}`, `-httpListenAddr=127.0.0.1:${PORT}`], { stdout: 'ignore', stderr: 'ignore' }) : undefined
  afterAll(async () => {
    server?.kill()
    await server?.exited
    rmSync(dir, { recursive: true, force: true })
  })
  // The feature reads the URL when it loads, so it is set before it is imported.
  process.env.CLOUDHATCH_VICTORIALOGS_URL = `http://127.0.0.1:${PORT}`
  const { logsFeature, shipLogs } = await import('..')

  test('shipped lines are found by a search of their project, by resource and by text', { timeout: 60_000 }, async () => {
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
    const [web, other] = await db
      .insert(projects)
      .values([
        { orgId: org!.id, name: 'web' },
        { orgId: org!.id, name: 'other' },
      ])
      .returning()
    await shipLogs([
      { projectId: web!.id, resourceId: 'i-1', stream: 'console', message: 'booted in 3s' },
      { projectId: web!.id, resourceId: 'i-2', stream: 'console', message: 'disk almost full' },
      { projectId: other!.id, resourceId: 'i-9', stream: 'console', message: 'booted elsewhere' },
    ])
    await fetch(`http://127.0.0.1:${PORT}/internal/force_flush`)
    const search = async (query: string) => {
      const res = await logsFeature.handle(
        new Request(`http://localhost/v1/projects/${web!.id}/logs?${query}`, { headers: { authorization: 'Bearer test-admin-token' } }),
      )
      expect(res.status).toBe(200)
      return ((await res.json()) as { items: { message: string }[] }).items.map((l) => l.message).toSorted()
    }
    await expect.poll(() => search(''), { timeout: 10_000 }).toEqual(['booted in 3s', 'disk almost full'])
    expect(await search('resourceId=i-2')).toEqual(['disk almost full'])
    expect(await search('q=booted')).toEqual(['booted in 3s'])
  })
})
