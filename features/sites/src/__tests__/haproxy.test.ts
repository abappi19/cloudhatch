import { afterAll, describe, expect, test } from 'vitest'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { env } from '@cloudhatch/core/consts/env'
import { db } from '@cloudhatch/db'
import { orgs, projects } from '@cloudhatch/db/schema/orgs.schema'
import { bucketJobs, buckets } from '@cloudhatch/feature-buckets'
import { enqueue, runOne } from '@cloudhatch/jobs'
import { sites, sitesHaproxy } from '..'

// A site served for real: SeaweedFS started by our run script, and HAProxy as this user on a high port with
// the sites' rendered config. Runs with CLOUDHATCH_TEST_SEAWEEDFS=1, CLOUDHATCH_SEAWEEDFS_BIN (a `weed`
// binary) and CLOUDHATCH_HAPROXY_BIN (HAProxy 2.4 or later); skipped otherwise.
const RUN = new URL('../../../../vendor/seaweedfs/4.56/run.sh', import.meta.url).pathname
const weed = process.env.CLOUDHATCH_SEAWEEDFS_BIN
const haproxy = process.env.CLOUDHATCH_HAPROXY_BIN
const enabled = process.env.CLOUDHATCH_TEST_SEAWEEDFS === '1' && Boolean(weed && existsSync(weed) && haproxy && existsSync(haproxy))
const PORT = 18_190

const until = async (check: () => Promise<boolean>, what: string) => {
  for (let i = 0; i < 300; i++, await Bun.sleep(200)) if (await check().catch(() => false)) return
  throw new Error(`Timed out waiting for ${what}`)
}
const get = (host: string, path: string) => fetch(`http://127.0.0.1:${PORT}${path}`, { headers: { host }, redirect: 'manual' })

describe.skipIf(!enabled)(
  'a site through HAProxy and SeaweedFS (set CLOUDHATCH_TEST_SEAWEEDFS=1, CLOUDHATCH_SEAWEEDFS_BIN and CLOUDHATCH_HAPROXY_BIN)',
  async () => {
    const dir = mkdtempSync(join(tmpdir(), 'cloudhatch-sites-'))
    const secret = () => crypto.randomUUID().replaceAll('-', '')
    const keys = {
      CLOUDHATCH_S3_ADMIN_KEY: `CHS3${secret().slice(0, 16).toUpperCase()}`,
      CLOUDHATCH_S3_ADMIN_SECRET: secret(),
      CLOUDHATCH_S3_FILER_JWT_KEY: secret(),
      CLOUDHATCH_SEAWEEDFS_FILER_READ_JWT_KEY: secret(),
      CLOUDHATCH_SEAWEEDFS_VOLUME_JWT_KEY: secret(),
      CLOUDHATCH_SEAWEEDFS_VOLUME_READ_JWT_KEY: secret(),
    }
    const store = enabled
      ? Bun.spawn(['sh', RUN], {
          env: { ...process.env, ...keys, CLOUDHATCH_SEAWEEDFS_BIN: weed, CLOUDHATCH_SEAWEEDFS_DIR: join(dir, 'weed') },
          stdout: 'ignore',
          stderr: 'ignore',
        })
      : undefined
    Object.assign(env, keys, { CLOUDHATCH_S3_URL: 'http://127.0.0.1:8333', CLOUDHATCH_S3_FILER_URL: 'http://127.0.0.1:8888' })
    let proxy: ReturnType<typeof Bun.spawn> | undefined
    afterAll(async () => {
      proxy?.kill()
      store?.kill()
      await store?.exited
      rmSync(dir, { recursive: true, force: true })
    }, 60_000) // SeaweedFS takes a while to stop
    /** Writes the sites' config as the edge would, on a high port, and (re)starts HAProxy with it: what an apply does. */
    async function apply() {
      proxy?.kill()
      await proxy?.exited
      const { config } = await sitesHaproxy()
      const file = join(dir, 'haproxy.cfg')
      await Bun.write(
        file,
        `defaults\n  timeout connect 5s\n  timeout client 30s\n  timeout server 30s\n\n${config.replace('bind :80', `bind 127.0.0.1:${PORT}`)}`,
      )
      proxy = Bun.spawn([haproxy!, '-db', '-f', file], { stdout: 'ignore', stderr: 'ignore' })
      await until(() => get('any', '/').then(() => true), 'HAProxy')
    }

    test('serves index, SPA and error documents from the bucket, caches, and a purge empties the cache', { timeout: 120_000 }, async () => {
      await until(() => fetch(env.CLOUDHATCH_S3_URL).then(() => true), 'SeaweedFS')
      const [org] = await db.insert(orgs).values({ name: 'acme' }).returning()
      const [project] = await db.insert(projects).values({ orgId: org!.id, name: 'web' }).returning()
      const [bucket] = await db
        .insert(buckets)
        .values({ projectId: project!.id, name: `site-${Date.now()}`, public: true })
        .returning()
      await enqueueCreate(bucket!.id, project!.id)
      const objects = new Bun.S3Client({
        endpoint: env.CLOUDHATCH_S3_URL,
        bucket: bucket!.name,
        region: 'us-east-1',
        accessKeyId: keys.CLOUDHATCH_S3_ADMIN_KEY,
        secretAccessKey: keys.CLOUDHATCH_S3_ADMIN_SECRET,
      })
      for (const [key, body] of [
        ['web/index.html', 'HOME'],
        ['web/docs/index.html', 'DOCS'],
        ['web/app.js', 'v1'],
        ['web/404.html', 'NOT FOUND'],
      ])
        await objects.write(key!, body!)

      const site = { projectId: project!.id, bucketId: bucket!.id, prefix: 'web/', verifyToken: 'x', verifiedAt: new Date(), status: 'available' as const }
      await db.insert(sites).values([
        { ...site, hostname: 'www.example.com', errorDocument: '404.html' },
        { ...site, hostname: 'app.example.com', spa: true },
      ])
      await apply()

      expect(await (await get('www.example.com', '/')).text()).toBe('HOME')
      expect(await (await get('www.example.com', '/docs/')).text()).toBe('DOCS')
      const missing = await get('www.example.com', '/nope.html')
      expect([missing.status, missing.headers.get('location')]).toEqual([302, '/404.html'])
      expect(await (await get('www.example.com', '/404.html')).text()).toBe('NOT FOUND')
      expect(await (await get('app.example.com', '/some/route')).text()).toBe('HOME')
      expect(await (await get('app.example.com', '/app.js')).text()).toBe('v1')
      expect((await get('other.example.com', '/')).status).toBe(301) // not a site: off to HTTPS

      // The cache keeps serving v1 after the object changes, until a purge moves the site to a new cache.
      expect(await (await get('www.example.com', '/app.js')).text()).toBe('v1')
      await objects.write('web/app.js', 'v2')
      expect(await (await get('www.example.com', '/app.js')).text()).toBe('v1')
      await db.update(sites).set({ cacheGeneration: 1 })
      await apply()
      expect(await (await get('www.example.com', '/app.js')).text()).toBe('v2')
    })
  },
)

async function enqueueCreate(bucketId: string, projectId: string) {
  await enqueue({ kind: 'bucket.create', resourceType: 'bucket', resourceId: bucketId, projectId, actor: 'test' })
  while (await runOne(bucketJobs, 'test'));
}
