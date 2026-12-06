import { afterEach, expect, test, vi } from 'vitest'

// env.const.ts reads the environment once when it loads, so each case loads it afresh.
const saved = { ...process.env }
afterEach(() => {
  process.env = { ...saved }
  vi.resetModules()
})
const load = async (vars: Record<string, string>) => {
  Object.assign(process.env, vars)
  vi.resetModules()
  return (await import('../env.const')).env
}

test('the metrics and logs URLs are optional, and checked when set', async () => {
  expect(await load({})).toMatchObject({ CLOUDHATCH_VICTORIAMETRICS_URL: undefined, CLOUDHATCH_VICTORIALOGS_URL: undefined })
  expect(await load({ CLOUDHATCH_VICTORIAMETRICS_URL: 'http://127.0.0.1:8428', CLOUDHATCH_VICTORIALOGS_URL: 'http://127.0.0.1:9428' })).toMatchObject({
    CLOUDHATCH_VICTORIAMETRICS_URL: 'http://127.0.0.1:8428',
    CLOUDHATCH_VICTORIALOGS_URL: 'http://127.0.0.1:9428',
  })
  await expect(load({ CLOUDHATCH_VICTORIALOGS_URL: 'not a url' })).rejects.toThrow('CLOUDHATCH_VICTORIALOGS_URL must be a URL')
})

test('backups go beside the database unless CLOUDHATCH_BACKUP_DIR says where', async () => {
  expect((await load({ CLOUDHATCH_DB: '/var/lib/cloudhatch/cloudhatch.db' })).CLOUDHATCH_BACKUP_DIR).toBe('/var/lib/cloudhatch/backups')
  expect((await load({ CLOUDHATCH_BACKUP_DIR: '/mnt/backups' })).CLOUDHATCH_BACKUP_DIR).toBe('/mnt/backups')
})
